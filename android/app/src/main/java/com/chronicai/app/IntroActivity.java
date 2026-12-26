package com.chronicai.app;

import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.activity.EdgeToEdge;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.recyclerview.widget.RecyclerView;
import androidx.viewpager2.widget.ViewPager2;

public class IntroActivity extends AppCompatActivity {

    private static final String PREFS = "chronicai_prefs";
    private static final String KEY_INTRO_SEEN = "intro_seen";

    private static final String[][] SLIDES = {
        {
            "LIFELONG HEALTH VAULT",
            "Your Entire Medical Life in One Calm Place",
            "Scan handwritten or printed prescriptions & lab PDFs in seconds with bilingual AI OCR and structured biomarkers."
        },
        {
            "GROUNDED CLINICAL COPILOT",
            "Ask Anything About Your Labs & Meds",
            "Get clear answers grounded in your real medical history, active prescriptions, and clinical guidelines — never generic guesses."
        },
        {
            "DOCTOR QR & REALTIME ALERTS",
            "Instant Doctor Handover & Smart Reminders",
            "Share verified records via 2-mode QR consent and stay on track with daily medication reminders and vital trend alerts."
        }
    };

    private ViewPager2 pager;
    private LinearLayout dotsRow;
    private Button primaryBtn;
    private Button secondaryBtn;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (prefs.getBoolean(KEY_INTRO_SEEN, false)) {
            launchMain("/login");
            return;
        }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#04100D"));
        root.setPadding(dp(24), dp(48), dp(24), dp(32));

        // Top Bar (Logo + Skip)
        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);

        LinearLayout brandRow = new LinearLayout(this);
        brandRow.setOrientation(LinearLayout.HORIZONTAL);
        brandRow.setGravity(Gravity.CENTER_VERTICAL);
        brandRow.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.ic_launcher_round);
        LinearLayout.LayoutParams logoLp = new LinearLayout.LayoutParams(dp(38), dp(38));
        logoLp.rightMargin = dp(10);
        logo.setLayoutParams(logoLp);

        TextView brandTitle = new TextView(this);
        brandTitle.setText("ChronicAI");
        brandTitle.setTextColor(Color.WHITE);
        brandTitle.setTextSize(19f);
        brandTitle.setTypeface(Typeface.DEFAULT_BOLD);

        brandRow.addView(logo);
        brandRow.addView(brandTitle);

        TextView skipBtn = new TextView(this);
        skipBtn.setText("Skip");
        skipBtn.setTextColor(Color.parseColor("#34D399"));
        skipBtn.setTextSize(14f);
        skipBtn.setTypeface(Typeface.DEFAULT_BOLD);
        skipBtn.setPadding(dp(12), dp(8), dp(4), dp(8));
        skipBtn.setOnClickListener(v -> finishIntro("/login"));

        topBar.addView(brandRow);
        topBar.addView(skipBtn);
        root.addView(topBar);

        // ViewPager2 Slides
        pager = new ViewPager2(this);
        pager.setLayoutParams(new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f
        ));
        pager.setAdapter(new SlideAdapter());
        root.addView(pager);

        // Dots
        dotsRow = new LinearLayout(this);
        dotsRow.setOrientation(LinearLayout.HORIZONTAL);
        dotsRow.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams dotsLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        );
        dotsLp.bottomMargin = dp(20);
        dotsRow.setLayoutParams(dotsLp);
        root.addView(dotsRow);

        // Primary CTA
        primaryBtn = new Button(this);
        primaryBtn.setAllCaps(false);
        primaryBtn.setTextColor(Color.parseColor("#031A13"));
        primaryBtn.setTextSize(15f);
        primaryBtn.setTypeface(Typeface.DEFAULT_BOLD);
        primaryBtn.setBackground(pillBg("#10B981", 0, 16));
        LinearLayout.LayoutParams pLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, dp(52)
        );
        pLp.bottomMargin = dp(10);
        primaryBtn.setLayoutParams(pLp);
        root.addView(primaryBtn);

        // Secondary CTA
        secondaryBtn = new Button(this);
        secondaryBtn.setAllCaps(false);
        secondaryBtn.setText("Create Free Account");
        secondaryBtn.setTextColor(Color.WHITE);
        secondaryBtn.setTextSize(14f);
        secondaryBtn.setTypeface(Typeface.DEFAULT_BOLD);
        secondaryBtn.setBackground(pillBg("#0B1A16", Color.parseColor("#1E3A32"), 16));
        secondaryBtn.setLayoutParams(new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, dp(48)
        ));
        secondaryBtn.setOnClickListener(v -> finishIntro("/signup"));
        root.addView(secondaryBtn);

        setContentView(root);
        updateIndicators(0);

        pager.registerOnPageChangeCallback(new ViewPager2.OnPageChangeCallback() {
            @Override
            public void onPageSelected(int position) {
                updateIndicators(position);
            }
        });
    }

    private void updateIndicators(int active) {
        dotsRow.removeAllViews();
        for (int i = 0; i < SLIDES.length; i++) {
            View dot = new View(this);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                i == active ? dp(24) : dp(8), dp(8)
            );
            lp.setMargins(dp(4), 0, dp(4), 0);
            dot.setLayoutParams(lp);
            dot.setBackground(pillBg(i == active ? "#10B981" : "#1E3A32", 0, 99));
            dotsRow.addView(dot);
        }

        if (active < SLIDES.length - 1) {
            primaryBtn.setText("Next");
            primaryBtn.setOnClickListener(v -> pager.setCurrentItem(active + 1, true));
        } else {
            primaryBtn.setText("Sign In to ChronicAI");
            primaryBtn.setOnClickListener(v -> finishIntro("/login"));
        }
    }

    private void finishIntro(String targetPath) {
        getSharedPreferences(PREFS, MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_INTRO_SEEN, true)
            .apply();
        launchMain(targetPath);
    }

    private void launchMain(String targetPath) {
        Intent intent = new Intent(this, MainActivity.class);
        intent.putExtra("target_path", targetPath);
        startActivity(intent);
        finish();
    }

    private GradientDrawable pillBg(String fillHex, int strokeColor, int radiusDp) {
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(Color.parseColor(fillHex));
        gd.setCornerRadius(dp(radiusDp));
        if (strokeColor != 0) {
            gd.setStroke(dp(1), strokeColor);
        }
        return gd;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private class SlideAdapter extends RecyclerView.Adapter<SlideAdapter.VH> {
        @NonNull
        @Override
        public VH onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
            LinearLayout card = new LinearLayout(parent.getContext());
            card.setOrientation(LinearLayout.VERTICAL);
            card.setGravity(Gravity.CENTER_VERTICAL);
            card.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
            ));
            card.setPadding(dp(4), dp(20), dp(4), dp(20));

            TextView badge = new TextView(parent.getContext());
            badge.setTextColor(Color.parseColor("#34D399"));
            badge.setTextSize(11f);
            badge.setTypeface(Typeface.DEFAULT_BOLD);
            badge.setLetterSpacing(0.14f);
            badge.setPadding(dp(12), dp(6), dp(12), dp(6));
            badge.setBackground(pillBg("#0B2920", Color.parseColor("#10B981"), 99));
            LinearLayout.LayoutParams bLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT
            );
            bLp.bottomMargin = dp(18);
            badge.setLayoutParams(bLp);

            TextView title = new TextView(parent.getContext());
            title.setTextColor(Color.WHITE);
            title.setTextSize(28f);
            title.setTypeface(Typeface.DEFAULT_BOLD);
            title.setLineSpacing(dp(4), 1f);
            LinearLayout.LayoutParams tLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
            );
            tLp.bottomMargin = dp(14);
            title.setLayoutParams(tLp);

            TextView body = new TextView(parent.getContext());
            body.setTextColor(Color.parseColor("#94A3B8"));
            body.setTextSize(15.5f);
            body.setLineSpacing(dp(5), 1f);

            card.addView(badge);
            card.addView(title);
            card.addView(body);
            return new VH(card, badge, title, body);
        }

        @Override
        public void onBindViewHolder(@NonNull VH holder, int position) {
            holder.badge.setText(SLIDES[position][0]);
            holder.title.setText(SLIDES[position][1]);
            holder.body.setText(SLIDES[position][2]);
        }

        @Override
        public int getItemCount() {
            return SLIDES.length;
        }

        class VH extends RecyclerView.ViewHolder {
            final TextView badge;
            final TextView title;
            final TextView body;
            VH(View root, TextView badge, TextView title, TextView body) {
                super(root);
                this.badge = badge;
                this.title = title;
                this.body = body;
            }
        }
    }
}
