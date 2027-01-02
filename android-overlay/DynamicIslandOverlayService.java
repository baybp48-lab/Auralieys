package com.zynova.studio;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.text.TextUtils;
import android.transition.AutoTransition;
import android.transition.TransitionManager;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class DynamicIslandOverlayService extends Service {
    public static final String ACTION_UPDATE = "com.zynova.studio.DI_UPDATE";
    public static final String ACTION_HIDE = "com.zynova.studio.DI_HIDE";
    public static final String ACTION_MEDIA_EVENT = "com.zynova.studio.DI_MEDIA_EVENT";
    public static final String ACTION_FOREGROUND = "com.zynova.studio.DI_FOREGROUND";

    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_ARTIST = "artist";
    public static final String EXTRA_ALBUM = "album";
    public static final String EXTRA_PLAYING = "isPlaying";
    public static final String EXTRA_HAS_TRACK = "hasTrack";
    public static final String EXTRA_OVERLAY_ENABLED = "overlayEnabled";
    public static final String EXTRA_IN_FOREGROUND = "inForeground";
    public static final String EXTRA_SIZE = "size";
    public static final String EXTRA_STYLE = "style";
    public static final String EXTRA_PLAIN = "plain";
    public static final String EXTRA_GLASS = "glass";
    public static final String EXTRA_COLOR_MODE = "colorMode";
    public static final String EXTRA_GLOW = "glow";
    public static final String EXTRA_CARD_MODE = "cardMode";
    public static final String EXTRA_COVER_SHAPE = "coverShape";
    public static final String EXTRA_TOUCH = "touchAction";
    public static final String EXTRA_OFFSET_Y = "offsetY";
    public static final String EXTRA_OPACITY = "opacity";
    public static final String EXTRA_SHOW_PROGRESS = "showProgress";
    public static final String EXTRA_SHOW_BARS = "showBars";
    public static final String EXTRA_ACCENT_COLOR = "accentColor";
    public static final String EXTRA_ARTWORK_URL = "artworkUrl";
    public static final String EXTRA_DURATION_MS = "durationMs";
    public static final String EXTRA_POSITION_MS = "positionMs";
    public static final String EXTRA_SPEED = "playbackRate";
    public static final String EXTRA_COMMAND = "command";

    private static final String CHANNEL_ID = "zynova_media_playback";
    private static final int NOTIF_ID = 4201;

    private WindowManager windowManager;
    private FrameLayout outerContainer;
    private LinearLayout rootPill;
    private LinearLayout compactRow;
    private LinearLayout expandedRow;

    private ImageView compactArt;
    private TextView compactTitle;
    private TextView compactSub;
    private LinearLayout compactBarsRow;
    private View[] eqBars = new View[5];

    private ImageView expArt;
    private TextView expTitle;
    private TextView expArtist;
    private TextView btnOpenApp;
    private LinearLayout progressWrap;
    private TextView timeElapsed;
    private TextView timeRemaining;
    private FrameLayout progressTrack;
    private View progressFill;
    private ImageButton btnPrev;
    private ImageButton btnPlayPause;
    private ImageButton btnNext;
    private ImageButton btnCollapse;
    private LinearLayout ctrlRow;
    private WindowManager.LayoutParams layoutParams;

    private MediaSession mediaSession;
    private final ExecutorService artworkExecutor = Executors.newSingleThreadExecutor();
    private String loadedArtworkUrl = "";
    private Bitmap cachedArtworkBitmap = null;
    private int extractedAccentColor = Color.parseColor("#1ED760");
    private boolean foregroundStarted = false;

    private boolean isExpanded = false;
    private boolean isPlaying = false;
    private boolean hasTrack = false;
    private boolean overlayEnabled = true;
    private boolean appInForeground = true;

    private String currentTitle = "Zynova";
    private String currentArtist = "Siap memutar";
    private String currentAlbum = "Zynova";
    private String currentSize = "Sedang";
    private String currentStyle = "malam";
    private String currentPlain = "Hitam";
    private String currentGlass = "Buram";
    private String currentColorMode = "Sampul";
    private String currentGlow = "Lembut";
    private String currentCardMode = "Kartu";
    private String currentCoverShape = "Lingkaran";
    private String currentTouch = "Buka kartu";
    private int currentOffsetY = 12;
    private int currentOpacity = 96;
    private boolean showProgress = true;
    private boolean showBars = true;
    private String customAccentHex = "#1ED760";
    private String currentArtworkUrl = "";

    private long durationMs = 180000L;
    private long positionMs = 0L;
    private long lastSyncElapsedMs = 0L;
    private float playbackRate = 1.0f;
    private int barTick = 0;

    private final Handler handler = new Handler(Looper.getMainLooper());

    private final Runnable barAnimator = new Runnable() {
        @Override
        public void run() {
            if (rootPill == null) return;
            updateEqBarsFrame();
            updateProgressTick();
            if (isPlaying) {
                barTick++;
                handler.postDelayed(this, 130);
            }
        }
    };

    private int dp(float value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }

    private int safeParseColor(String hex, int fallback) {
        try {
            if (hex != null && !hex.isEmpty()) {
                return Color.parseColor(hex.trim());
            }
        } catch (Exception ignored) { }
        return fallback;
    }

    private int withAlpha(int color, int alpha) {
        return Color.argb(
                Math.max(0, Math.min(255, alpha)),
                Color.red(color),
                Color.green(color),
                Color.blue(color));
    }

    private boolean isLightSurface() {
        if ("Putih".equals(currentPlain)) return true;
        if ("siang".equals(currentStyle) && !"Hitam".equals(currentPlain)) return true;
        return false;
    }

    private int getActiveAccentColor() {
        if ("Sampul".equals(currentColorMode) && cachedArtworkBitmap != null) {
            return extractedAccentColor;
        }
        if ("Kustom".equals(currentColorMode)) {
            return safeParseColor(customAccentHex, Color.parseColor("#1ED760"));
        }
        if ("senja".equals(currentStyle)) return Color.parseColor("#FF6B35");
        if ("embun".equals(currentStyle)) return Color.parseColor("#22D3EE");
        if ("kristal".equals(currentStyle)) return Color.parseColor("#A5F3FC");
        if ("siang".equals(currentStyle)) return Color.parseColor("#10B981");
        return safeParseColor(customAccentHex, Color.parseColor("#1ED760"));
    }

    private int[] getSurfaceColors() {
        int baseAlpha = Math.round((Math.max(60, Math.min(100, currentOpacity)) / 100f) * 255f);
        if ("Bening".equals(currentGlass)) {
            baseAlpha = Math.max(145, Math.round(baseAlpha * 0.80f));
        }

        if ("Putih".equals(currentPlain) || ("siang".equals(currentStyle) && !"Hitam".equals(currentPlain))) {
            return new int[] {
                    withAlpha(Color.parseColor("#FFFFFF"), baseAlpha),
                    withAlpha(Color.parseColor("#ECECF2"), baseAlpha)
            };
        }
        if ("senja".equals(currentStyle)) {
            return new int[] {
                    withAlpha(Color.parseColor("#1E0F18"), baseAlpha),
                    withAlpha(Color.parseColor("#0B0A12"), baseAlpha)
            };
        }
        if ("embun".equals(currentStyle)) {
            return new int[] {
                    withAlpha(Color.parseColor("#0A1D24"), baseAlpha),
                    withAlpha(Color.parseColor("#050B0E"), baseAlpha)
            };
        }
        if ("kristal".equals(currentStyle)) {
            return new int[] {
                    withAlpha(Color.parseColor("#1E222D"), Math.max(150, Math.round(baseAlpha * 0.86f))),
                    withAlpha(Color.parseColor("#0C0E14"), Math.max(170, Math.round(baseAlpha * 0.90f)))
            };
        }
        // Authentic glossy iPhone obsidian black
        return new int[] {
                withAlpha(Color.parseColor("#0C0C0F"), baseAlpha),
                withAlpha(Color.parseColor("#030305"), baseAlpha)
        };
    }

    private int extractVibrantAccent(Bitmap bmp) {
        try {
            int stepX = Math.max(1, bmp.getWidth() / 12);
            int stepY = Math.max(1, bmp.getHeight() / 12);
            int bestColor = Color.parseColor("#1ED760");
            float bestScore = -1f;
            float[] hsv = new float[3];
            for (int x = 0; x < bmp.getWidth(); x += stepX) {
                for (int y = 0; y < bmp.getHeight(); y += stepY) {
                    int px = bmp.getPixel(x, y);
                    Color.colorToHSV(px, hsv);
                    float sat = hsv[1];
                    float val = hsv[2];
                    if (val < 0.25f || sat < 0.2f) continue;
                    float score = sat * 1.4f + val * 0.7f;
                    if (score > bestScore) {
                        bestScore = score;
                        hsv[1] = Math.min(0.9f, Math.max(0.55f, sat));
                        hsv[2] = Math.min(0.98f, Math.max(0.75f, val));
                        bestColor = Color.HSVToColor(hsv);
                    }
                }
            }
            return bestColor;
        } catch (Exception ignored) {
            return Color.parseColor("#1ED760");
        }
    }

    private Bitmap makeShapedArtwork(Bitmap src, int sizePx, boolean circle) {
        if (src == null) return null;
        try {
            Bitmap out = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(out);
            float scale = Math.max(
                    (float) sizePx / Math.max(1, src.getWidth()),
                    (float) sizePx / Math.max(1, src.getHeight()));
            Bitmap scaled = Bitmap.createScaledBitmap(
                    src,
                    Math.max(1, Math.round(src.getWidth() * scale)),
                    Math.max(1, Math.round(src.getHeight() * scale)),
                    true);
            int offX = Math.max(0, (scaled.getWidth() - sizePx) / 2);
            int offY = Math.max(0, (scaled.getHeight() - sizePx) / 2);
            Bitmap cropped = Bitmap.createBitmap(scaled, offX, offY, sizePx, sizePx);
            if (scaled != src && scaled != cropped) scaled.recycle();

            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            paint.setShader(new BitmapShader(cropped, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
            RectF rect = new RectF(0, 0, sizePx, sizePx);
            float radius = circle ? sizePx / 2f : sizePx * 0.26f;
            canvas.drawRoundRect(rect, radius, radius, paint);
            return out;
        } catch (Exception ignored) {
            return src;
        }
    }

    private String formatMs(long ms) {
        long totalSec = Math.max(0L, ms / 1000L);
        long min = totalSec / 60L;
        long sec = totalSec % 60L;
        return String.format(Locale.US, "%d:%02d", min, sec);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        initMediaSession();
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        lastSyncElapsedMs = SystemClock.elapsedRealtime();
        promoteForegroundNotification();
    }

    private void initMediaSession() {
        if (mediaSession != null) return;
        mediaSession = new MediaSession(this, "ZynovaMediaSession");
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            mediaSession.setFlags(
                    MediaSession.FLAG_HANDLES_MEDIA_BUTTONS
                            | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        }
        AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build();
        mediaSession.setPlaybackToLocal(attrs);
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                DynamicIslandPlugin.emitMediaAction("play");
            }

            @Override
            public void onPause() {
                DynamicIslandPlugin.emitMediaAction("pause");
            }

            @Override
            public void onSkipToNext() {
                DynamicIslandPlugin.emitMediaAction("next");
            }

            @Override
            public void onSkipToPrevious() {
                DynamicIslandPlugin.emitMediaAction("prev");
            }

            @Override
            public void onStop() {
                DynamicIslandPlugin.emitMediaAction("pause");
            }

            @Override
            public void onSeekTo(long pos) {
                DynamicIslandPlugin.emitMediaAction("seek:" + Math.max(0L, pos));
            }
        });
        mediaSession.setActive(true);
    }

    private void promoteForegroundNotification() {
        Notification notif = buildNotification();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NOTIF_ID, notif);
            }
            foregroundStarted = true;
        } catch (Exception ignored) {
            foregroundStarted = false;
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) return START_STICKY;

        String action = intent.getAction();
        if (ACTION_HIDE.equals(action)) {
            removeOverlay();
            if (mediaSession != null) {
                mediaSession.setActive(false);
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
            foregroundStarted = false;
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_MEDIA_EVENT.equals(action)) {
            String cmd = intent.getStringExtra(EXTRA_COMMAND);
            if (cmd != null) {
                DynamicIslandPlugin.emitMediaAction(cmd);
            }
            return START_STICKY;
        }

        if (ACTION_FOREGROUND.equals(action)) {
            appInForeground = intent.getBooleanExtra(EXTRA_IN_FOREGROUND, true);
            syncFloatingOverlayVisibility();
            return START_STICKY;
        }

        String title = intent.getStringExtra(EXTRA_TITLE);
        String artist = intent.getStringExtra(EXTRA_ARTIST);
        String album = intent.getStringExtra(EXTRA_ALBUM);
        if (title != null && !title.isEmpty()) currentTitle = title;
        if (artist != null) currentArtist = artist;
        if (album != null && !album.isEmpty()) currentAlbum = album;

        isPlaying = intent.getBooleanExtra(EXTRA_PLAYING, false);
        hasTrack = intent.getBooleanExtra(EXTRA_HAS_TRACK, true);
        overlayEnabled = intent.getBooleanExtra(EXTRA_OVERLAY_ENABLED, true);
        if (intent.hasExtra(EXTRA_IN_FOREGROUND)) {
            appInForeground = intent.getBooleanExtra(EXTRA_IN_FOREGROUND, appInForeground);
        }

        String size = intent.getStringExtra(EXTRA_SIZE);
        if (size != null && !size.isEmpty()) currentSize = size;
        String style = intent.getStringExtra(EXTRA_STYLE);
        if (style != null && !style.isEmpty()) currentStyle = style;
        String plain = intent.getStringExtra(EXTRA_PLAIN);
        if (plain != null && !plain.isEmpty()) currentPlain = plain;
        String glass = intent.getStringExtra(EXTRA_GLASS);
        if (glass != null && !glass.isEmpty()) currentGlass = glass;
        String colorMode = intent.getStringExtra(EXTRA_COLOR_MODE);
        if (colorMode != null && !colorMode.isEmpty()) currentColorMode = colorMode;
        String glow = intent.getStringExtra(EXTRA_GLOW);
        if (glow != null && !glow.isEmpty()) currentGlow = glow;
        String cardMode = intent.getStringExtra(EXTRA_CARD_MODE);
        if (cardMode != null && !cardMode.isEmpty()) currentCardMode = cardMode;
        String coverShape = intent.getStringExtra(EXTRA_COVER_SHAPE);
        if (coverShape != null && !coverShape.isEmpty()) currentCoverShape = coverShape;
        String touch = intent.getStringExtra(EXTRA_TOUCH);
        if (touch != null && !touch.isEmpty()) currentTouch = touch;
        if (intent.hasExtra(EXTRA_OFFSET_Y)) {
            currentOffsetY = Math.max(4, Math.min(80, intent.getIntExtra(EXTRA_OFFSET_Y, 12)));
        }
        if (intent.hasExtra(EXTRA_OPACITY)) {
            currentOpacity = Math.max(60, Math.min(100, intent.getIntExtra(EXTRA_OPACITY, 96)));
        }
        if (intent.hasExtra(EXTRA_SHOW_PROGRESS)) {
            showProgress = intent.getBooleanExtra(EXTRA_SHOW_PROGRESS, true);
        }
        if (intent.hasExtra(EXTRA_SHOW_BARS)) {
            showBars = intent.getBooleanExtra(EXTRA_SHOW_BARS, true);
        }
        String accentHex = intent.getStringExtra(EXTRA_ACCENT_COLOR);
        if (accentHex != null && !accentHex.isEmpty()) {
            customAccentHex = accentHex;
        }

        if (intent.hasExtra(EXTRA_DURATION_MS)) {
            durationMs = Math.max(1000L, intent.getLongExtra(EXTRA_DURATION_MS, 180000L));
        }
        if (intent.hasExtra(EXTRA_POSITION_MS)) {
            positionMs = Math.max(0L, intent.getLongExtra(EXTRA_POSITION_MS, 0L));
            lastSyncElapsedMs = SystemClock.elapsedRealtime();
        }
        if (intent.hasExtra(EXTRA_SPEED)) {
            playbackRate = Math.max(0.25f, Math.min(3.0f, intent.getFloatExtra(EXTRA_SPEED, 1.0f)));
        }

        String nextArt = intent.getStringExtra(EXTRA_ARTWORK_URL);
        if (nextArt != null && !nextArt.equals(currentArtworkUrl)) {
            currentArtworkUrl = nextArt;
            loadArtworkAsync(nextArt);
        }

        updateMediaSessionState();
        if (!foregroundStarted) {
            promoteForegroundNotification();
        } else {
            updateNotification();
        }

        syncFloatingOverlayVisibility();
        return START_STICKY;
    }

    private void syncFloatingOverlayVisibility() {
        boolean canDraw = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this);
        boolean shouldShowPill = overlayEnabled && hasTrack && !appInForeground && canDraw;

        if (!shouldShowPill) {
            handler.post(this::removeOverlay);
            return;
        }

        handler.post(() -> {
            ensureOverlayView();
            refreshOverlayContent();
        });
    }

    private void loadArtworkAsync(final String url) {
        if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) {
            loadedArtworkUrl = "";
            cachedArtworkBitmap = getAppFallbackBitmap();
            extractedAccentColor = safeParseColor(customAccentHex, Color.parseColor("#1ED760"));
            handler.post(this::refreshOverlayContent);
            return;
        }
        if (url.equals(loadedArtworkUrl) && cachedArtworkBitmap != null) {
            return;
        }
        artworkExecutor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(url).openConnection();
                conn.setConnectTimeout(6000);
                conn.setReadTimeout(6000);
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty("User-Agent", "Zynova/2.5 Android");
                int code = conn.getResponseCode();
                if (code >= 200 && code < 400) {
                    final int maxBytes = 2 * 1024 * 1024;
                    int declaredLen = conn.getContentLength();
                    if (declaredLen > maxBytes) {
                        return;
                    }
                    try (InputStream is = conn.getInputStream();
                         ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                        byte[] buf = new byte[8192];
                        int total = 0;
                        int read;
                        while ((read = is.read(buf)) != -1) {
                            total += read;
                            if (total > maxBytes) {
                                return;
                            }
                            bos.write(buf, 0, read);
                        }
                        byte[] data = bos.toByteArray();
                        BitmapFactory.Options bounds = new BitmapFactory.Options();
                        bounds.inJustDecodeBounds = true;
                        BitmapFactory.decodeByteArray(data, 0, data.length, bounds);
                        int maxDim = 256;
                        int sample = 1;
                        while ((bounds.outWidth / sample) > maxDim * 2 || (bounds.outHeight / sample) > maxDim * 2) {
                            sample *= 2;
                        }
                        BitmapFactory.Options opts = new BitmapFactory.Options();
                        opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
                        opts.inSampleSize = Math.max(1, sample);
                        Bitmap raw = BitmapFactory.decodeByteArray(data, 0, data.length, opts);
                        if (raw != null) {
                            Bitmap scaled = raw;
                            if (raw.getWidth() > maxDim || raw.getHeight() > maxDim) {
                                float ratio = Math.min((float) maxDim / raw.getWidth(), (float) maxDim / raw.getHeight());
                                int w = Math.max(1, Math.round(raw.getWidth() * ratio));
                                int h = Math.max(1, Math.round(raw.getHeight() * ratio));
                                scaled = Bitmap.createScaledBitmap(raw, w, h, true);
                                if (scaled != raw) raw.recycle();
                            }
                            final Bitmap finalBmp = scaled;
                            final int accent = extractVibrantAccent(finalBmp);
                            handler.post(() -> {
                                if (url.equals(currentArtworkUrl)) {
                                    loadedArtworkUrl = url;
                                    cachedArtworkBitmap = finalBmp;
                                    extractedAccentColor = accent;
                                    updateMediaSessionState();
                                    updateNotification();
                                    refreshOverlayContent();
                                }
                            });
                            return;
                        }
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private Bitmap getAppFallbackBitmap() {
        try {
            int iconRes = getApplicationInfo().icon;
            if (iconRes != 0) {
                return BitmapFactory.decodeResource(getResources(), iconRes);
            }
        } catch (Exception ignored) { }
        return null;
    }

    private void updateMediaSessionState() {
        if (mediaSession == null) return;
        mediaSession.setActive(hasTrack || isPlaying);

        Bitmap art = cachedArtworkBitmap != null ? cachedArtworkBitmap : getAppFallbackBitmap();
        MediaMetadata.Builder meta = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, currentArtist.isEmpty() ? "Zynova" : currentArtist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, durationMs);
        if (art != null) {
            meta.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, art);
        }
        mediaSession.setMetadata(meta.build());

        long actions = PlaybackState.ACTION_PLAY
                | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                | PlaybackState.ACTION_SEEK_TO
                | PlaybackState.ACTION_STOP;
        int state = isPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
        PlaybackState pb = new PlaybackState.Builder()
                .setActions(actions)
                .setState(state, positionMs, isPlaying ? playbackRate : 0f)
                .build();
        mediaSession.setPlaybackState(pb);
    }

    private void ensureOverlayView() {
        if (outerContainer != null || windowManager == null) return;

        outerContainer = new FrameLayout(this);
        outerContainer.setClipChildren(false);
        outerContainer.setClipToPadding(false);

        rootPill = new LinearLayout(this);
        rootPill.setOrientation(LinearLayout.VERTICAL);
        rootPill.setGravity(Gravity.CENTER_VERTICAL);
        rootPill.setClipToPadding(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            rootPill.setElevation(dp(14));
        }

        // === COMPACT iPHONE DYNAMIC ISLAND ROW ===
        compactRow = new LinearLayout(this);
        compactRow.setOrientation(LinearLayout.HORIZONTAL);
        compactRow.setGravity(Gravity.CENTER_VERTICAL);

        compactArt = new ImageView(this);
        compactArt.setScaleType(ImageView.ScaleType.CENTER_CROP);
        LinearLayout.LayoutParams cArtLp = new LinearLayout.LayoutParams(dp(24), dp(24));
        cArtLp.setMarginEnd(dp(9));
        compactRow.addView(compactArt, cArtLp);

        LinearLayout compactTextCol = new LinearLayout(this);
        compactTextCol.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams cTextLp = new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        cTextLp.setMarginEnd(dp(10));

        compactTitle = new TextView(this);
        compactTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        compactTitle.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        compactTitle.setSingleLine(true);
        compactTitle.setEllipsize(TextUtils.TruncateAt.END);
        compactTextCol.addView(compactTitle);

        compactSub = new TextView(this);
        compactSub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 9.5f);
        compactSub.setSingleLine(true);
        compactSub.setEllipsize(TextUtils.TruncateAt.END);
        compactTextCol.addView(compactSub);

        compactRow.addView(compactTextCol, cTextLp);

        compactBarsRow = new LinearLayout(this);
        compactBarsRow.setOrientation(LinearLayout.HORIZONTAL);
        compactBarsRow.setGravity(Gravity.CENTER);
        for (int i = 0; i < eqBars.length; i++) {
            View bar = new View(this);
            GradientDrawable bBg = new GradientDrawable();
            bBg.setCornerRadius(dp(99));
            bBg.setColor(Color.parseColor("#1ED760"));
            bar.setBackground(bBg);
            LinearLayout.LayoutParams bLp = new LinearLayout.LayoutParams(dp(3), dp(6 + (i % 3) * 4));
            bLp.setMarginStart(i == 0 ? 0 : dp(2));
            eqBars[i] = bar;
            compactBarsRow.addView(bar, bLp);
        }
        compactRow.addView(compactBarsRow);

        // === EXPANDED iPHONE MEDIA CARD ===
        expandedRow = new LinearLayout(this);
        expandedRow.setOrientation(LinearLayout.VERTICAL);
        expandedRow.setVisibility(View.GONE);

        LinearLayout headerRow = new LinearLayout(this);
        headerRow.setOrientation(LinearLayout.HORIZONTAL);
        headerRow.setGravity(Gravity.CENTER_VERTICAL);

        expArt = new ImageView(this);
        expArt.setScaleType(ImageView.ScaleType.CENTER_CROP);
        LinearLayout.LayoutParams eArtLp = new LinearLayout.LayoutParams(dp(48), dp(48));
        eArtLp.setMarginEnd(dp(12));
        headerRow.addView(expArt, eArtLp);

        LinearLayout infoCol = new LinearLayout(this);
        infoCol.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams infoLp = new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        infoLp.setMarginEnd(dp(8));

        expTitle = new TextView(this);
        expTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        expTitle.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        expTitle.setSingleLine(true);
        expTitle.setEllipsize(TextUtils.TruncateAt.END);
        infoCol.addView(expTitle);

        expArtist = new TextView(this);
        expArtist.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        expArtist.setSingleLine(true);
        expArtist.setEllipsize(TextUtils.TruncateAt.END);
        infoCol.addView(expArtist);

        headerRow.addView(infoCol, infoLp);

        btnOpenApp = new TextView(this);
        btnOpenApp.setText("Buka");
        btnOpenApp.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        btnOpenApp.setTypeface(Typeface.DEFAULT_BOLD);
        btnOpenApp.setPadding(dp(11), dp(5), dp(11), dp(5));
        btnOpenApp.setOnClickListener(v -> {
            openMainApp();
            setExpanded(false);
        });
        headerRow.addView(btnOpenApp);

        expandedRow.addView(headerRow);

        // Live progress scrubber line
        progressWrap = new LinearLayout(this);
        progressWrap.setOrientation(LinearLayout.HORIZONTAL);
        progressWrap.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams pWrapLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        pWrapLp.topMargin = dp(12);

        timeElapsed = new TextView(this);
        timeElapsed.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        timeElapsed.setTypeface(Typeface.MONOSPACE);
        timeElapsed.setText("0:00");
        progressWrap.addView(timeElapsed);

        progressTrack = new FrameLayout(this);
        LinearLayout.LayoutParams trLp = new LinearLayout.LayoutParams(0, dp(4), 1f);
        trLp.setMarginStart(dp(8));
        trLp.setMarginEnd(dp(8));
        progressFill = new View(this);
        FrameLayout.LayoutParams flLp = new FrameLayout.LayoutParams(dp(12), dp(4));
        progressTrack.addView(progressFill, flLp);
        progressWrap.addView(progressTrack, trLp);

        timeRemaining = new TextView(this);
        timeRemaining.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        timeRemaining.setTypeface(Typeface.MONOSPACE);
        timeRemaining.setText("-3:00");
        progressWrap.addView(timeRemaining);

        expandedRow.addView(progressWrap, pWrapLp);

        // Sleek vector media controls row
        ctrlRow = new LinearLayout(this);
        ctrlRow.setOrientation(LinearLayout.HORIZONTAL);
        ctrlRow.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams cRowLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        cRowLp.topMargin = dp(10);

        btnPrev = makeIconButton(android.R.drawable.ic_media_previous, dp(38), dp(20));
        btnPrev.setOnClickListener(v -> DynamicIslandPlugin.emitMediaAction("prev"));

        btnPlayPause = makeIconButton(android.R.drawable.ic_media_play, dp(46), dp(24));
        btnPlayPause.setOnClickListener(v -> DynamicIslandPlugin.emitMediaAction("toggle"));

        btnNext = makeIconButton(android.R.drawable.ic_media_next, dp(38), dp(20));
        btnNext.setOnClickListener(v -> DynamicIslandPlugin.emitMediaAction("next"));

        btnCollapse = makeIconButton(android.R.drawable.ic_menu_close_clear_cancel, dp(34), dp(16));
        btnCollapse.setOnClickListener(v -> setExpanded(false));

        ctrlRow.addView(btnPrev);
        ctrlRow.addView(btnPlayPause);
        ctrlRow.addView(btnNext);
        ctrlRow.addView(btnCollapse);
        expandedRow.addView(ctrlRow, cRowLp);

        rootPill.addView(compactRow);
        rootPill.addView(expandedRow);

        FrameLayout.LayoutParams pillLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        pillLp.gravity = Gravity.CENTER_HORIZONTAL;
        outerContainer.addView(rootPill, pillLp);

        int overlayType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;

        layoutParams = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                overlayType,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                        | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                PixelFormat.TRANSLUCENT);
        layoutParams.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        layoutParams.x = 0;
        layoutParams.y = dp(currentOffsetY);

        attachDragAndTapListener();

        try {
            windowManager.addView(outerContainer, layoutParams);
        } catch (Exception ignored) {
            outerContainer = null;
            rootPill = null;
        }
    }

    private ImageButton makeIconButton(int iconRes, int btnSizePx, int iconPadSource) {
        ImageButton btn = new ImageButton(this);
        btn.setImageResource(iconRes);
        btn.setScaleType(ImageView.ScaleType.FIT_CENTER);
        int pad = Math.max(dp(6), (btnSizePx - iconPadSource) / 2);
        btn.setPadding(pad, pad, pad, pad);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(btnSizePx, btnSizePx);
        lp.setMarginStart(dp(6));
        lp.setMarginEnd(dp(6));
        btn.setLayoutParams(lp);
        return btn;
    }

    private void attachDragAndTapListener() {
        rootPill.setOnTouchListener(new View.OnTouchListener() {
            private int startX, startY;
            private float touchX, touchY;
            private boolean dragged = false;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                if (layoutParams == null || windowManager == null || outerContainer == null) return false;
                switch (event.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = layoutParams.x;
                        startY = layoutParams.y;
                        touchX = event.getRawX();
                        touchY = event.getRawY();
                        dragged = false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        float dx = event.getRawX() - touchX;
                        float dy = event.getRawY() - touchY;
                        if (Math.abs(dx) > dp(6) || Math.abs(dy) > dp(6)) {
                            dragged = true;
                        }
                        if (dragged) {
                            layoutParams.x = startX + Math.round(dx);
                            layoutParams.y = Math.max(dp(4), startY + Math.round(dy));
                            try {
                                windowManager.updateViewLayout(outerContainer, layoutParams);
                            } catch (Exception ignored) { }
                        }
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (!dragged) {
                            if (!isExpanded && "Jeda / Putar".equals(currentTouch)) {
                                DynamicIslandPlugin.emitMediaAction("toggle");
                            } else {
                                setExpanded(!isExpanded);
                            }
                        } else if (Math.abs(layoutParams.x) < dp(40)) {
                            // Subtle snap back toward top-center notch area
                            layoutParams.x = 0;
                            try {
                                windowManager.updateViewLayout(outerContainer, layoutParams);
                            } catch (Exception ignored) { }
                        }
                        return true;
                    default:
                        return false;
                }
            }
        });
    }

    private void setExpanded(boolean expanded) {
        isExpanded = expanded;
        if (rootPill == null || layoutParams == null || windowManager == null || outerContainer == null) return;
        try {
            AutoTransition tr = new AutoTransition();
            tr.setDuration(190);
            TransitionManager.beginDelayedTransition(outerContainer, tr);
        } catch (Exception ignored) { }
        applyVisualStyling();
        if (expanded) {
            compactRow.setVisibility(View.GONE);
            expandedRow.setVisibility(View.VISIBLE);
            layoutParams.width = dp("Ringkas".equals(currentCardMode) ? 276 : 316);
        } else {
            compactRow.setVisibility(View.VISIBLE);
            expandedRow.setVisibility(View.GONE);
            layoutParams.width = WindowManager.LayoutParams.WRAP_CONTENT;
        }
        try {
            windowManager.updateViewLayout(outerContainer, layoutParams);
        } catch (Exception ignored) { }
    }

    private void applyVisualStyling() {
        if (rootPill == null) return;
        boolean light = isLightSurface();
        int accent = getActiveAccentColor();
        int[] surf = getSurfaceColors();
        int primaryText = light ? Color.parseColor("#09090B") : Color.WHITE;
        int secondaryText = light ? Color.parseColor("#52525B") : Color.parseColor("#B4B4BE");

        GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, surf);
        bg.setCornerRadius(dp(isExpanded ? 28 : 99));

        int strokeWidth = "Cerah".equals(currentGlow) ? dp(1.5f) : dp(1);
        int strokeColor;
        if ("Mati".equals(currentGlow)) {
            strokeColor = withAlpha(light ? Color.BLACK : Color.WHITE, 28);
        } else if ("Cerah".equals(currentGlow)) {
            strokeColor = withAlpha(accent, isPlaying ? 210 : 120);
        } else {
            strokeColor = isExpanded || isPlaying
                    ? withAlpha(accent, 115)
                    : withAlpha(light ? Color.BLACK : Color.WHITE, 55);
        }
        bg.setStroke(strokeWidth, strokeColor);
        rootPill.setBackground(bg);

        if (isExpanded) {
            rootPill.setPadding(dp(16), dp(14), dp(16), dp(13));
        } else {
            int padH = "Kecil".equals(currentSize) ? dp(9) : "Lebar".equals(currentSize) ? dp(15) : dp(11);
            int padV = "Kecil".equals(currentSize) ? dp(6) : dp(7);
            rootPill.setPadding(padH, padV, padH, padV);
        }

        if (compactTitle != null) {
            compactTitle.setTextColor(primaryText);
            compactTitle.setMaxWidth(dp("Kecil".equals(currentSize) ? 105 : "Lebar".equals(currentSize) ? 195 : 148));
        }
        if (compactSub != null) {
            compactSub.setTextColor(secondaryText);
            compactSub.setVisibility("Lebar".equals(currentSize) ? View.VISIBLE : View.GONE);
        }
        if (compactBarsRow != null) {
            compactBarsRow.setVisibility(showBars ? View.VISIBLE : View.GONE);
        }
        if (expTitle != null) expTitle.setTextColor(primaryText);
        if (expArtist != null) expArtist.setTextColor(secondaryText);
        if (timeElapsed != null) timeElapsed.setTextColor(secondaryText);
        if (timeRemaining != null) timeRemaining.setTextColor(secondaryText);

        if (btnOpenApp != null) {
            GradientDrawable openBg = new GradientDrawable();
            openBg.setCornerRadius(dp(99));
            openBg.setColor(accent);
            btnOpenApp.setBackground(openBg);
            double lum = (0.299 * Color.red(accent) + 0.587 * Color.green(accent) + 0.114 * Color.blue(accent)) / 255.0;
            btnOpenApp.setTextColor(lum > 0.58 ? Color.parseColor("#08110B") : Color.WHITE);
        }

        if (progressWrap != null) {
            progressWrap.setVisibility(showProgress && !"Ringkas".equals(currentCardMode) ? View.VISIBLE : View.GONE);
        }
        if (progressTrack != null) {
            GradientDrawable trBg = new GradientDrawable();
            trBg.setCornerRadius(dp(99));
            trBg.setColor(withAlpha(light ? Color.BLACK : Color.WHITE, 45));
            progressTrack.setBackground(trBg);
        }
        if (progressFill != null) {
            GradientDrawable fBg = new GradientDrawable();
            fBg.setCornerRadius(dp(99));
            fBg.setColor(accent);
            progressFill.setBackground(fBg);
        }

        int subtleBtnBg = withAlpha(light ? Color.BLACK : Color.WHITE, light ? 22 : 34);
        styleMediaBtn(btnPrev, subtleBtnBg, primaryText);
        styleMediaBtn(btnNext, subtleBtnBg, primaryText);
        styleMediaBtn(btnCollapse, subtleBtnBg, secondaryText);
        styleMediaBtn(btnPlayPause, withAlpha(accent, isPlaying ? 245 : 220),
                ((0.299 * Color.red(accent) + 0.587 * Color.green(accent) + 0.114 * Color.blue(accent)) / 255.0) > 0.58
                        ? Color.parseColor("#07120A")
                        : Color.WHITE);

        if (layoutParams != null) {
            layoutParams.y = dp(currentOffsetY);
            if (!isExpanded) {
                layoutParams.width = WindowManager.LayoutParams.WRAP_CONTENT;
            }
        }
    }

    private void styleMediaBtn(ImageButton btn, int bgColor, int tintColor) {
        if (btn == null) return;
        GradientDrawable gd = new GradientDrawable();
        gd.setShape(GradientDrawable.OVAL);
        gd.setColor(bgColor);
        btn.setBackground(gd);
        btn.setColorFilter(tintColor);
    }

    private void updateEqBarsFrame() {
        int accent = getActiveAccentColor();
        int muted = withAlpha(isLightSurface() ? Color.BLACK : Color.WHITE, 90);
        int[] pattern = new int[] { 38, 92, 62, 100, 48 };
        for (int i = 0; i < eqBars.length; i++) {
            View bar = eqBars[i];
            if (bar == null) continue;
            float heightDp;
            if (isPlaying) {
                double phase = (barTick * 0.65) + (i * 1.15);
                double wave = 0.25 + 0.75 * Math.abs(Math.sin(phase) * 0.65 + Math.cos(phase * 0.7) * 0.35);
                heightDp = Math.max(4f, (float) (wave * 15.0 * (0.75 + 0.25 * (pattern[i] / 100.0))));
            } else {
                heightDp = 4f + (i % 2) * 2f;
            }
            ViewGroup.LayoutParams lp = bar.getLayoutParams();
            if (lp != null) {
                lp.height = dp(heightDp);
                bar.setLayoutParams(lp);
            }
            GradientDrawable gd = new GradientDrawable();
            gd.setCornerRadius(dp(99));
            gd.setColor(isPlaying ? accent : muted);
            bar.setBackground(gd);
        }
    }

    private void updateProgressTick() {
        if (progressTrack == null || progressFill == null || timeElapsed == null || timeRemaining == null) return;
        long nowElapsed = SystemClock.elapsedRealtime();
        long estPos = positionMs;
        if (isPlaying && lastSyncElapsedMs > 0) {
            estPos = positionMs + Math.round((nowElapsed - lastSyncElapsedMs) * playbackRate);
        }
        estPos = Math.max(0L, Math.min(durationMs, estPos));
        timeElapsed.setText(formatMs(estPos));
        timeRemaining.setText("-" + formatMs(Math.max(0L, durationMs - estPos)));

        int trackWidth = progressTrack.getWidth();
        if (trackWidth > 0 && durationMs > 0) {
            float ratio = Math.max(0.02f, Math.min(1f, (float) estPos / (float) durationMs));
            ViewGroup.LayoutParams lp = progressFill.getLayoutParams();
            lp.width = Math.max(dp(4), Math.round(trackWidth * ratio));
            progressFill.setLayoutParams(lp);
        }
    }

    private void refreshOverlayContent() {
        if (rootPill == null) return;
        applyVisualStyling();

        if (compactTitle != null) compactTitle.setText(currentTitle);
        if (compactSub != null) compactSub.setText(currentArtist.isEmpty() ? "Zynova" : currentArtist);
        if (expTitle != null) expTitle.setText(currentTitle);
        if (expArtist != null) expArtist.setText(currentArtist.isEmpty() ? "Zynova" : currentArtist);
        if (btnPlayPause != null) {
            btnPlayPause.setImageResource(isPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play);
        }

        boolean circleCover = "Lingkaran".equals(currentCoverShape);
        Bitmap srcBmp = cachedArtworkBitmap != null ? cachedArtworkBitmap : getAppFallbackBitmap();
        if (srcBmp != null) {
            if (compactArt != null) {
                compactArt.setImageBitmap(makeShapedArtwork(srcBmp, dp(24), circleCover));
            }
            if (expArt != null) {
                expArt.setImageBitmap(makeShapedArtwork(srcBmp, dp(48), circleCover));
            }
        } else {
            int accent = getActiveAccentColor();
            GradientDrawable ph = new GradientDrawable();
            ph.setColor(withAlpha(accent, 70));
            ph.setCornerRadius(circleCover ? dp(99) : dp(8));
            if (compactArt != null) compactArt.setImageDrawable(ph);
            if (expArt != null) expArt.setImageDrawable(ph);
        }

        if (outerContainer != null && layoutParams != null && windowManager != null) {
            try {
                windowManager.updateViewLayout(outerContainer, layoutParams);
            } catch (Exception ignored) { }
        }

        handler.removeCallbacks(barAnimator);
        handler.post(barAnimator);
    }

    private void openMainApp() {
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch != null) {
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(launch);
        }
    }

    private void removeOverlay() {
        handler.removeCallbacks(barAnimator);
        if (outerContainer != null && windowManager != null) {
            try {
                windowManager.removeView(outerContainer);
            } catch (Exception ignored) { }
            outerContainer = null;
            rootPill = null;
        }
        isExpanded = false;
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Pemutar Musik Zynova",
                    NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Kontrol pemutaran musik, layar kunci, dan Dynamic Island Zynova");
            ch.setShowBadge(false);
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private PendingIntent makeMediaActionIntent(String cmd, int requestCode) {
        Intent act = new Intent(this, DynamicIslandOverlayService.class);
        act.setAction(ACTION_MEDIA_EVENT);
        act.putExtra(EXTRA_COMMAND, cmd);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getService(this, requestCode, act, flags);
    }

    private Notification.Action buildMediaAction(int iconRes, String title, PendingIntent intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return new Notification.Action.Builder(
                    Icon.createWithResource(this, iconRes), title, intent).build();
        }
        return new Notification.Action.Builder(iconRes, title, intent).build();
    }

    private Notification buildNotification() {
        Intent openIntent = getPackageManager().getLaunchIntentForPackage(getPackageName());
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getActivity(
                this,
                100,
                openIntent != null ? openIntent : new Intent(),
                piFlags);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        int smallIcon = getApplicationInfo().icon != 0
                ? getApplicationInfo().icon
                : android.R.drawable.ic_media_play;

        Bitmap largeArt = cachedArtworkBitmap != null ? cachedArtworkBitmap : getAppFallbackBitmap();

        builder
                .setContentTitle(currentTitle != null ? currentTitle : "Zynova")
                .setContentText(currentArtist != null && !currentArtist.isEmpty() ? currentArtist : "Zynova")
                .setSmallIcon(smallIcon)
                .setContentIntent(pi)
                .setOnlyAlertOnce(true)
                .setOngoing(isPlaying)
                .setVisibility(Notification.VISIBILITY_PUBLIC);

        if (largeArt != null) {
            builder.setLargeIcon(largeArt);
        }

        builder.addAction(buildMediaAction(
                android.R.drawable.ic_media_previous,
                "Sebelumnya",
                makeMediaActionIntent("prev", 101)));
        builder.addAction(buildMediaAction(
                isPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                isPlaying ? "Jeda" : "Putar",
                makeMediaActionIntent("toggle", 102)));
        builder.addAction(buildMediaAction(
                android.R.drawable.ic_media_next,
                "Berikutnya",
                makeMediaActionIntent("next", 103)));

        if (mediaSession != null) {
            Notification.MediaStyle style = new Notification.MediaStyle()
                    .setMediaSession(mediaSession.getSessionToken())
                    .setShowActionsInCompactView(0, 1, 2);
            builder.setStyle(style);
        }

        return builder.build();
    }

    private void updateNotification() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(NOTIF_ID, buildNotification());
            }
        } catch (Exception ignored) { }
    }

    @Override
    public void onDestroy() {
        removeOverlay();
        if (mediaSession != null) {
            try {
                mediaSession.setActive(false);
                mediaSession.release();
            } catch (Exception ignored) { }
            mediaSession = null;
        }
        artworkExecutor.shutdownNow();
        foregroundStarted = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
