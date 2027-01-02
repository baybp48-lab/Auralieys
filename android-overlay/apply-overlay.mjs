import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const javaPkgDir = path.join(androidDir, 'app/src/main/java/com/zynova/studio');
const manifestPath = path.join(androidDir, 'app/src/main/AndroidManifest.xml');
const mainActivityPath = path.join(javaPkgDir, 'MainActivity.java');

if (!fs.existsSync(androidDir)) {
  console.error('android/ directory not found. Run `npx cap add android` first.');
  process.exit(1);
}

fs.mkdirSync(javaPkgDir, { recursive: true });

// 1. Copy native Dynamic Island plugin & foreground overlay service
for (const file of ['DynamicIslandOverlayService.java', 'DynamicIslandPlugin.java']) {
  const src = path.join(rootDir, 'android-overlay', file);
  const dst = path.join(javaPkgDir, file);
  fs.copyFileSync(src, dst);
  console.log(`Copied ${file} -> ${dst}`);
}

// 2. Patch MainActivity.java to register DynamicIslandPlugin
if (fs.existsSync(mainActivityPath)) {
  let java = fs.readFileSync(mainActivityPath, 'utf8');
  if (!java.includes('DynamicIslandPlugin')) {
    if (!java.includes('import android.os.Bundle;')) {
      java = java.replace(
        'import com.getcapacitor.BridgeActivity;',
        'import android.os.Bundle;\nimport com.getcapacitor.BridgeActivity;'
      );
    }
    if (/public class MainActivity extends BridgeActivity\s*\{\s*\}/.test(java)) {
      java = java.replace(
        /public class MainActivity extends BridgeActivity\s*\{\s*\}/,
        `public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DynamicIslandPlugin.class);
        super.onCreate(savedInstanceState);
    }
}`
      );
    } else if (/public class MainActivity extends BridgeActivity\s*\{/.test(java)) {
      java = java.replace(
        /public class MainActivity extends BridgeActivity\s*\{/,
        `public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DynamicIslandPlugin.class);
        super.onCreate(savedInstanceState);
    }`
      );
      java = java.replace(/\s*\}\s*$/, '\n}');
    }
    fs.writeFileSync(mainActivityPath, java, 'utf8');
    console.log('Patched MainActivity.java with registerPlugin(DynamicIslandPlugin.class)');
  }
}

// 3. Patch AndroidManifest.xml with overlay + foreground service permissions and service entry
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');
  const perms = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
  ];
  for (const perm of perms) {
    if (!xml.includes(perm)) {
      xml = xml.replace('</manifest>', `    ${perm}\n</manifest>`);
    }
  }
  if (!xml.includes('android:allowBackup=')) {
    xml = xml.replace('<application', '<application android:allowBackup="true"');
  }
  if (!xml.includes('DynamicIslandOverlayService')) {
    const serviceBlock = `        <service
            android:name=".DynamicIslandOverlayService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="mediaPlayback" />\n`;
    xml = xml.replace('</application>', `${serviceBlock}    </application>`);
  }
  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('Patched AndroidManifest.xml with overlay permissions & DynamicIslandOverlayService');
}

// 4. Sync Zynova app icon into Android launcher mipmap folders if present
const zynovaIconSrc = path.join(rootDir, 'public/pwa-512x512.png');
const androidResDir = path.join(androidDir, 'app/src/main/res');
if (fs.existsSync(zynovaIconSrc) && fs.existsSync(androidResDir)) {
  const mipmapDirs = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];
  let copiedIcons = 0;
  for (const dir of mipmapDirs) {
    const dirPath = path.join(androidResDir, dir);
    if (!fs.existsSync(dirPath)) continue;
    for (const targetName of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      const targetPath = path.join(dirPath, targetName);
      if (fs.existsSync(targetPath)) {
        fs.copyFileSync(zynovaIconSrc, targetPath);
        copiedIcons++;
      }
    }
  }
  if (copiedIcons > 0) {
    console.log(`Synced Zynova launcher icon to ${copiedIcons} Android mipmap assets`);
  }
}

// 5. Sync app versionCode/versionName, lock applicationId, and apply consistent signingConfig
const versionJsonPath = path.join(rootDir, 'public/version.json');
const gradlePath = path.join(androidDir, 'app/build.gradle');
if (fs.existsSync(gradlePath)) {
  try {
    let gradle = fs.readFileSync(gradlePath, 'utf8');

    // Keep applicationId fixed forever so Android recognizes every APK as an update to the same app
    gradle = gradle.replace(/applicationId\s+"[^"]*"/, 'applicationId "com.zynova.studio"');

    let baseVersionCode = 250;
    let versionName = '2.5.0';
    if (fs.existsSync(versionJsonPath)) {
      const manifest = JSON.parse(fs.readFileSync(versionJsonPath, 'utf8'));
      if (typeof manifest.versionCode === 'number' && Number.isFinite(manifest.versionCode)) {
        baseVersionCode = Math.max(1, Math.round(manifest.versionCode));
      }
      if (typeof manifest.version === 'string' && manifest.version.trim()) {
        versionName = manifest.version.trim();
      }
    }

    // Ensure versionCode strictly increases on every CI run to prevent INSTALL_FAILED_VERSION_DOWNGRADE
    const runNumberRaw = Number(process.env.ZYNOVA_GITHUB_RUN_NUMBER || '0');
    const runOffset = Number.isFinite(runNumberRaw) && runNumberRaw > 0 ? Math.round(runNumberRaw) : 0;
    const finalVersionCode = baseVersionCode + runOffset;

    gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${finalVersionCode}`);
    gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

    // Inject env-backed signingConfig so every APK update shares identical SHA-256 signature
    const ksPath = (process.env.ZYNOVA_KEYSTORE_PATH || '').trim();
    if (ksPath && fs.existsSync(ksPath) && !gradle.includes('zynova {')) {
      const signingBlock = `    signingConfigs {
        zynova {
            def ksPath = System.getenv("ZYNOVA_KEYSTORE_PATH")
            if (ksPath) {
                storeFile file(ksPath)
                storePassword System.getenv("ZYNOVA_KEYSTORE_PASSWORD") ?: "android"
                keyAlias System.getenv("ZYNOVA_KEY_ALIAS") ?: "androiddebugkey"
                keyPassword System.getenv("ZYNOVA_KEY_PASSWORD") ?: (System.getenv("ZYNOVA_KEYSTORE_PASSWORD") ?: "android")
            }
        }
    }
    buildTypes {`;
      if (gradle.includes('signingConfigs {')) {
        gradle = gradle.replace(
          /signingConfigs\s*\{/,
          `signingConfigs {\n        zynova {\n            def ksPath = System.getenv("ZYNOVA_KEYSTORE_PATH")\n            if (ksPath) {\n                storeFile file(ksPath)\n                storePassword System.getenv("ZYNOVA_KEYSTORE_PASSWORD") ?: "android"\n                keyAlias System.getenv("ZYNOVA_KEY_ALIAS") ?: "androiddebugkey"\n                keyPassword System.getenv("ZYNOVA_KEY_PASSWORD") ?: (System.getenv("ZYNOVA_KEYSTORE_PASSWORD") ?: "android")\n            }\n        }`
        );
      } else {
        gradle = gradle.replace(/\s*buildTypes\s*\{/, `\n${signingBlock}`);
      }
    }

    if (gradle.includes('signingConfigs {') && gradle.includes('zynova {')) {
      // Ensure debug buildType uses signingConfigs.zynova (without duplicate lines)
      if (/debug\s*\{/.test(gradle)) {
        if (!/debug\s*\{[\s\S]{0,180}signingConfig\s+signingConfigs\.zynova/.test(gradle)) {
          gradle = gradle.replace(
            /debug\s*\{/,
            `debug {\n            signingConfig signingConfigs.zynova`
          );
        }
      } else {
        gradle = gradle.replace(
          /buildTypes\s*\{/,
          `buildTypes {\n        debug {\n            signingConfig signingConfigs.zynova\n        }`
        );
      }
      // Ensure release buildType also uses signingConfigs.zynova (without duplicate lines)
      if (/release\s*\{/.test(gradle)) {
        if (!/release\s*\{[\s\S]{0,180}signingConfig\s+signingConfigs\.zynova/.test(gradle)) {
          gradle = gradle.replace(
            /release\s*\{/,
            `release {\n            signingConfig signingConfigs.zynova`
          );
        }
      }
    }

    fs.writeFileSync(gradlePath, gradle, 'utf8');
    console.log(
      `Synced Android build.gradle -> com.zynova.studio v${versionName} (versionCode ${finalVersionCode})`
    );
  } catch (err) {
    console.warn('Skipped Gradle sync:', err?.message || err);
  }
}
