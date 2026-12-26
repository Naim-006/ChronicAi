"use client";

import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { LocalNotifications } from "@capacitor/local-notifications";
import { StatusBar, Style } from "@capacitor/status-bar";
import { Share } from "@capacitor/share";

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

export async function initNativeAndroidShell(isDarkTheme = true): Promise<() => void> {
  if (!isNativeAndroid()) return () => {};

  document.documentElement.classList.add("native-android");

  try {
    await StatusBar.setStyle({ style: isDarkTheme ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({ color: isDarkTheme ? "#04100d" : "#f8fafc" });
  } catch {
    // StatusBar may not be available on all webviews
  }

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display === "prompt") {
      await LocalNotifications.requestPermissions();
    }
  } catch {
    // Ignore permission prompt failures
  }

  const backHandler = await App.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack && window.history.length > 1) {
      window.history.back();
    } else {
      App.exitApp();
    }
  });

  return () => {
    backHandler.remove();
  };
}

export async function triggerNativeAlertNotification(title: string, body: string, id = Date.now() % 100000) {
  if (!isNativeAndroid()) return false;
  try {
    await LocalNotifications.schedule({
      notifications: [
        {
          id,
          title,
          body,
          schedule: { at: new Date(Date.now() + 250) },
          sound: undefined,
          smallIcon: "ic_stat_icon_config_sample",
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export async function shareNativeText(title: string, text: string, url?: string) {
  if (!isNativeAndroid()) return false;
  try {
    await Share.share({ title, text, url, dialogTitle: title });
    return true;
  } catch {
    return false;
  }
}
