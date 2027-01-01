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

// 5. Sync app versionCode & versionName from public/version.json into android/app/build.gradle
const versionJsonPath = path.join(rootDir, 'public/version.json');
const gradlePath = path.join(androidDir, 'app/build.gradle');
if (fs.existsSync(versionJsonPath) && fs.existsSync(gradlePath)) {
  try {
    const manifest = JSON.parse(fs.readFileSync(versionJsonPath, 'utf8'));
    let gradle = fs.readFileSync(gradlePath, 'utf8');
    if (typeof manifest.versionCode === 'number' && Number.isFinite(manifest.versionCode)) {
      gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${Math.round(manifest.versionCode)}`);
    }
    if (typeof manifest.version === 'string' && manifest.version.trim()) {
      gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${manifest.version.trim()}"`);
    }
    fs.writeFileSync(gradlePath, gradle, 'utf8');
    console.log(`Synced Android build.gradle version -> ${manifest.version} (${manifest.versionCode})`);
  } catch (err) {
    console.warn('Skipped Gradle version sync:', err?.message || err);
  }
}
