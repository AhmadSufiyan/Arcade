# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Preserve Capacitor & Aether Drift JavascriptInterface bridges across R8 minification
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class com.soldierofgalaxy.sog.MainActivity$NativeBridge {
    public *;
}
-keepclassmembers class com.soldierofgalaxy.sog.MainActivity$PlayBillingBridge {
    public *;
}
-keep class com.android.billingclient.** { *; }
-keep class com.google.android.play.core.** { *; }

# Strip verbose debug logging in release builds while keeping clean stack line numbers
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int i(...);
    public static int d(...);
}
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
