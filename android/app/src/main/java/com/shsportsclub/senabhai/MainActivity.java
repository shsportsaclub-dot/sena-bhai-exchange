package com.shsportsclub.senabhai;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

public final class MainActivity extends Activity {
    private WebView web;
    private FrameLayout container;
    private View fullscreen;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private AlertDialog problem;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        container = new FrameLayout(this);
        container.setBackgroundColor(Color.rgb(11,21,40));
        container.setOnApplyWindowInsetsListener((v,insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(bars.left,bars.top,bars.right,bars.bottom);
            }
            return insets;
        });
        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                String address = request.getUrl().toString();
                if (!request.isForMainFrame()) return !OriginPolicy.https(address);
                if (OriginPolicy.inside(address)) return false;
                if (request.hasGesture() && OriginPolicy.https(address)) openOutside(address);
                return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showUnavailable();
            }
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 400) showUnavailable();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreen != null) { callback.onCustomViewHidden(); return; }
                fullscreen=view;fullscreenCallback=callback;
                web.setVisibility(View.GONE);
                container.addView(view,new FrameLayout.LayoutParams(-1,-1));
            }
            @Override public void onHideCustomView() { closeFullscreen(); }
        });
        web.setDownloadListener((url,agent,disposition,mime,length) -> {
            if (OriginPolicy.https(url)) openOutside(url);
        });
        container.addView(web,new FrameLayout.LayoutParams(-1,-1));
        setContentView(container);
        if (saved == null || web.restoreState(saved) == null) web.loadUrl(OriginPolicy.HOME);
    }
    private void openOutside(String url) {
        try {
            Intent intent=new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(intent);
        } catch (android.content.ActivityNotFoundException ignored) {
            new AlertDialog.Builder(this).setMessage("No browser is available to open this link.").setPositiveButton("OK",null).show();
        }
    }
    private void showUnavailable() {
        if(isFinishing() || (problem != null && problem.isShowing())) return;
        problem=new AlertDialog.Builder(this).setTitle("Sena Bhai is unavailable")
            .setMessage("Check your internet connection and try again.")
            .setPositiveButton("Retry",(d,w)->web.loadUrl(OriginPolicy.HOME))
            .setNegativeButton("Close",null).show();
    }
    private void closeFullscreen() {
        if(fullscreen==null)return;
        container.removeView(fullscreen);
        fullscreen=null;
        web.setVisibility(View.VISIBLE);
        if(fullscreenCallback!=null){fullscreenCallback.onCustomViewHidden();fullscreenCallback=null;}
    }
    @Override public void onBackPressed() {
        if (fullscreen != null) closeFullscreen();
        else if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }
    @Override protected void onSaveInstanceState(Bundle out) { web.saveState(out);super.onSaveInstanceState(out); }
    @Override protected void onPause() { web.onPause();super.onPause(); }
    @Override protected void onResume() { super.onResume();web.onResume(); }
    @Override protected void onDestroy() {
        closeFullscreen();
        ((ViewGroup)web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
