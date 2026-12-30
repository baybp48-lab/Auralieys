package com.zynova.studio;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

public class DynamicIslandOverlayService extends Service {
    public static final String ACTION_UPDATE = "com.zynova.studio.DI_UPDATE";
    public static final String ACTION_HIDE = "com.zynova.studio.DI_HIDE";
    public static final String ACTION_MEDIA_EVENT = "com.zynova.studio.DI_MEDIA_EVENT";

    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_ARTIST = "artist";
    public static final String EXTRA_PLAYING = "isPlaying";
    public static final String EXTRA_SIZE = "size";
    public static final String EXTRA_STYLE = "style";
    public static final String EXTRA_COMMAND = "command";

    private static final String CHANNEL_ID = "zynova_dynamic_island";
    private static final int NOTIF_ID = 4201;

    private WindowManager windowManager;
    private LinearLayout rootPill;
    private LinearLayout compactRow;
    private LinearLayout expandedRow;
    private View dotIndicator;
    private TextView compactTitle;
    private TextView compactBars;
    private TextView expTitle;
    private TextView expArtist;
    private TextView btnPlayPause;
    private WindowManager.LayoutParams layoutParams;

    private boolean isExpanded = false;
    private boolean isPlaying = false;
    private String currentTitle = "Zynova";
    private String currentArtist = "Siap memutar";
    private String currentSize = "Sedang";
    private int barTick = 0;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable barAnimator = new Runnable() {
        @Override
        public void run() {
            if (compactBars != null && rootPill != null) {
                if (isPlaying) {
                    String[] frames = new String[] { "▁▃▆", "▃▇▄", "▆▂▇", "▄▆▂" };
                    compactBars.setText(frames[barTick % frames.length]);
                    compactBars.setTextColor(Color.parseColor("#1ED760"));
                    barTick++;
                    handler.postDelayed(this, 260);
                } else {
                    compactBars.setText("•••");
                    compactBars.setTextColor(Color.parseColor("#9CA3AF"));
                }
            }
        }
    };

    private int dp(float value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        startForeground(NOTIF_ID, buildNotification(currentTitle, currentArtist, isPlaying));
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) return START_STICKY;

        String action = intent.getAction();
        if (ACTION_HIDE.equals(action)) {
            removeOverlay();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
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

        String title = intent.getStringExtra(EXTRA_TITLE);
        String artist = intent.getStringExtra(EXTRA_ARTIST);
        if (title != null && !title.isEmpty()) currentTitle = title;
        if (artist != null) currentArtist = artist;
        isPlaying = intent.getBooleanExtra(EXTRA_PLAYING, false);
        String size = intent.getStringExtra(EXTRA_SIZE);
        if (size != null && !size.isEmpty()) currentSize = size;

        updateNotification();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            removeOverlay();
            return START_STICKY;
        }

        handler.post(() -> {
            ensureOverlayView();
            refreshOverlayContent();
        });

        return START_STICKY;
    }

    private void ensureOverlayView() {
        if (rootPill != null || windowManager == null) return;

        rootPill = new LinearLayout(this);
        rootPill.setOrientation(LinearLayout.VERTICAL);
        rootPill.setGravity(Gravity.CENTER_VERTICAL);
        rootPill.setPadding(dp(12), dp(7), dp(12), dp(7));

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor("#EE0A0A0E"));
        bg.setCornerRadius(dp(99));
        bg.setStroke(dp(1), Color.parseColor("#3DFFFFFF"));
        rootPill.setBackground(bg);

        // Compact iPhone capsule row
        compactRow = new LinearLayout(this);
        compactRow.setOrientation(LinearLayout.HORIZONTAL);
        compactRow.setGravity(Gravity.CENTER_VERTICAL);

        dotIndicator = new View(this);
        GradientDrawable dotBg = new GradientDrawable();
        dotBg.setShape(GradientDrawable.OVAL);
        dotBg.setColor(Color.parseColor("#1ED760"));
        dotIndicator.setBackground(dotBg);
        LinearLayout.LayoutParams dotLp = new LinearLayout.LayoutParams(dp(10), dp(10));
        dotLp.setMarginEnd(dp(8));
        compactRow.addView(dotIndicator, dotLp);

        compactTitle = new TextView(this);
        compactTitle.setTextColor(Color.WHITE);
        compactTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        compactTitle.setTypeface(Typeface.DEFAULT_BOLD);
        compactTitle.setSingleLine(true);
        compactTitle.setEllipsize(TextUtils.TruncateAt.END);
        compactTitle.setMaxWidth(dp(150));
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        titleLp.setMarginEnd(dp(8));
        compactRow.addView(compactTitle, titleLp);

        compactBars = new TextView(this);
        compactBars.setText("•••");
        compactBars.setTextColor(Color.parseColor("#1ED760"));
        compactBars.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        compactRow.addView(compactBars);

        // Expanded iPhone card row (tap capsule to toggle)
        expandedRow = new LinearLayout(this);
        expandedRow.setOrientation(LinearLayout.VERTICAL);
        expandedRow.setVisibility(View.GONE);
        expandedRow.setPadding(dp(2), dp(2), dp(2), dp(2));

        LinearLayout infoRow = new LinearLayout(this);
        infoRow.setOrientation(LinearLayout.HORIZONTAL);
        infoRow.setGravity(Gravity.CENTER_VERTICAL);

        LinearLayout textCol = new LinearLayout(this);
        textCol.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams colLp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        colLp.setMarginEnd(dp(8));

        expTitle = new TextView(this);
        expTitle.setTextColor(Color.WHITE);
        expTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        expTitle.setTypeface(Typeface.DEFAULT_BOLD);
        expTitle.setSingleLine(true);
        expTitle.setEllipsize(TextUtils.TruncateAt.END);
        textCol.addView(expTitle);

        expArtist = new TextView(this);
        expArtist.setTextColor(Color.parseColor("#A1A1AA"));
        expArtist.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        expArtist.setSingleLine(true);
        expArtist.setEllipsize(TextUtils.TruncateAt.END);
        textCol.addView(expArtist);

        infoRow.addView(textCol, colLp);

        TextView btnOpen = makeChipButton("Buka", Color.parseColor("#1ED760"), Color.parseColor("#051B0C"));
        btnOpen.setOnClickListener(v -> {
            openMainApp();
            setExpanded(false);
        });
        infoRow.addView(btnOpen);

        expandedRow.addView(infoRow);

        LinearLayout ctrlRow = new LinearLayout(this);
        ctrlRow.setOrientation(LinearLayout.HORIZONTAL);
        ctrlRow.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams ctrlLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        ctrlLp.topMargin = dp(8);

        TextView btnPrev = makeCtrlButton("⏮");
        btnPrev.setOnClickListener(v -> DynamicIslandPlugin.emitMediaAction("prev"));

        btnPlayPause = makeCtrlButton(isPlaying ? "⏸" : "▶");
        btnPlayPause.setOnClickListener(v -> DynamicIslandPlugin.emitMediaAction("toggle"));

        TextView btnNext = makeCtrlButton("⏭");
        btnNext.setOnClickListener(v -> DynamicIslandPlugin.emitMediaAction("next"));

        TextView btnClose = makeCtrlButton("✕");
        btnClose.setOnClickListener(v -> setExpanded(false));

        ctrlRow.addView(btnPrev);
        ctrlRow.addView(btnPlayPause);
        ctrlRow.addView(btnNext);
        ctrlRow.addView(btnClose);
        expandedRow.addView(ctrlRow, ctrlLp);

        rootPill.addView(compactRow);
        rootPill.addView(expandedRow);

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
        layoutParams.y = dp(10);

        attachDragAndTapListener();

        try {
            windowManager.addView(rootPill, layoutParams);
        } catch (Exception ignored) {
            rootPill = null;
        }
    }

    private TextView makeCtrlButton(String label) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextColor(Color.WHITE);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        tv.setGravity(Gravity.CENTER);
        tv.setPadding(dp(12), dp(4), dp(12), dp(4));
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(Color.parseColor("#22FFFFFF"));
        gd.setCornerRadius(dp(99));
        tv.setBackground(gd);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.setMarginStart(dp(4));
        lp.setMarginEnd(dp(4));
        tv.setLayoutParams(lp);
        return tv;
    }

    private TextView makeChipButton(String label, int bgColor, int fgColor) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextColor(fgColor);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        tv.setTypeface(Typeface.DEFAULT_BOLD);
        tv.setPadding(dp(10), dp(4), dp(10), dp(4));
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(bgColor);
        gd.setCornerRadius(dp(99));
        tv.setBackground(gd);
        return tv;
    }

    private void attachDragAndTapListener() {
        rootPill.setOnTouchListener(new View.OnTouchListener() {
            private int startX, startY;
            private float touchX, touchY;
            private boolean dragged = false;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                if (layoutParams == null || windowManager == null) return false;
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
                                windowManager.updateViewLayout(rootPill, layoutParams);
                            } catch (Exception ignored) { }
                        }
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (!dragged) {
                            setExpanded(!isExpanded);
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
        if (rootPill == null || layoutParams == null || windowManager == null) return;
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor("#F20A0A0E"));
        bg.setStroke(dp(1), Color.parseColor(expanded ? "#551ED760" : "#3DFFFFFF"));
        if (expanded) {
            bg.setCornerRadius(dp(24));
            rootPill.setPadding(dp(14), dp(10), dp(14), dp(10));
            compactRow.setVisibility(View.GONE);
            expandedRow.setVisibility(View.VISIBLE);
            layoutParams.width = dp(280);
        } else {
            bg.setCornerRadius(dp(99));
            rootPill.setPadding(dp(12), dp(7), dp(12), dp(7));
            compactRow.setVisibility(View.VISIBLE);
            expandedRow.setVisibility(View.GONE);
            layoutParams.width = WindowManager.LayoutParams.WRAP_CONTENT;
        }
        rootPill.setBackground(bg);
        try {
            windowManager.updateViewLayout(rootPill, layoutParams);
        } catch (Exception ignored) { }
    }

    private void refreshOverlayContent() {
        if (compactTitle != null) {
            compactTitle.setText(currentTitle);
            if ("Kecil".equals(currentSize)) {
                compactTitle.setMaxWidth(dp(108));
            } else if ("Lebar".equals(currentSize)) {
                compactTitle.setMaxWidth(dp(205));
            } else {
                compactTitle.setMaxWidth(dp(150));
            }
        }
        if (expTitle != null) expTitle.setText(currentTitle);
        if (expArtist != null) expArtist.setText(currentArtist.isEmpty() ? "Zynova" : currentArtist);
        if (btnPlayPause != null) btnPlayPause.setText(isPlaying ? "⏸" : "▶");
        if (dotIndicator != null) {
            GradientDrawable d = new GradientDrawable();
            d.setShape(GradientDrawable.OVAL);
            d.setColor(Color.parseColor(isPlaying ? "#1ED760" : "#71717A"));
            dotIndicator.setBackground(d);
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
        if (rootPill != null && windowManager != null) {
            try {
                windowManager.removeView(rootPill);
            } catch (Exception ignored) { }
            rootPill = null;
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Zynova Dynamic Island",
                    NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Menampilkan kapsul musik mengambang di atas aplikasi lain");
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private Notification buildNotification(String title, String artist, boolean playing) {
        Intent openIntent = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pi = PendingIntent.getActivity(
                this,
                0,
                openIntent != null ? openIntent : new Intent(),
                PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0));

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        return builder
                .setContentTitle(title != null ? title : "Zynova")
                .setContentText((artist != null && !artist.isEmpty() ? artist : "Audio aktif") + (playing ? " · Memutar" : " · Jeda"))
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentIntent(pi)
                .setOngoing(true)
                .build();
    }

    private void updateNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.notify(NOTIF_ID, buildNotification(currentTitle, currentArtist, isPlaying));
        }
    }

    @Override
    public void onDestroy() {
        removeOverlay();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
