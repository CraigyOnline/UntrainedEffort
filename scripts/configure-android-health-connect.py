#!/usr/bin/env python3
"""
Prepares the generated Android project for Health Connect. Run in CI right
after `cap add android`, from the repository root. Safe to run twice.

Does three things the Capacitor template and the health plugin don't:
  1. Raises minSdkVersion to 26, which Health Connect requires.
  2. Declares the screens Android's permission dialog links to (the
     permissions rationale, and "view permission usage" on Android 14+).
     Without them Android silently refuses to show the permission dialog.
  3. Strips every health permission the plugin declares except the two
     this app actually reads (weight and steps), and adds the <queries>
     entry needed on older Android versions to find Health Connect.
"""
import re
import sys
from pathlib import Path

ANDROID = Path("android")
MANIFEST = ANDROID / "app/src/main/AndroidManifest.xml"
VARIABLES = ANDROID / "variables.gradle"

MARKER = "androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE"
MIN_SDK = 26

REMOVE_PERMISSIONS = [
    "WRITE_STEPS",
    "READ_DISTANCE",
    "WRITE_DISTANCE",
    "READ_ACTIVE_CALORIES_BURNED",
    "WRITE_ACTIVE_CALORIES_BURNED",
    "READ_HEART_RATE",
    "WRITE_HEART_RATE",
    "WRITE_WEIGHT",
]

RATIONALE_FILTER = """
            <intent-filter>
                <action android:name="androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" />
            </intent-filter>
        """

PERMISSION_USAGE_ALIAS = """
        <activity-alias
            android:name="ViewPermissionUsageActivity"
            android:exported="true"
            android:permission="android.permission.START_VIEW_PERMISSION_USAGE"
            android:targetActivity=".MainActivity">
            <intent-filter>
                <action android:name="android.intent.action.VIEW_PERMISSION_USAGE" />
                <category android:name="android.intent.category.HEALTH_PERMISSIONS" />
            </intent-filter>
        </activity-alias>
    """


def fail(message: str) -> None:
    print(f"error: {message}", file=sys.stderr)
    sys.exit(1)


def raise_min_sdk() -> None:
    text = VARIABLES.read_text()
    match = re.search(r"minSdkVersion\s*=\s*(\d+)", text)
    if not match:
        fail("minSdkVersion not found in android/variables.gradle")
    if int(match.group(1)) >= MIN_SDK:
        return
    VARIABLES.write_text(
        text[: match.start()] + f"minSdkVersion = {MIN_SDK}" + text[match.end() :]
    )
    print(f"minSdkVersion raised from {match.group(1)} to {MIN_SDK}")


def patch_manifest() -> None:
    text = MANIFEST.read_text()
    if MARKER in text:
        print("manifest already configured")
        return

    if "xmlns:tools=" not in text:
        text, n = re.subn(
            r"<manifest\b",
            '<manifest xmlns:tools="http://schemas.android.com/tools"',
            text,
            count=1,
        )
        if n != 1:
            fail("<manifest> tag not found")

    # The rationale filter goes on MainActivity, the app's only activity.
    activity_end = text.find("</activity>")
    if activity_end == -1:
        fail("no </activity> found in AndroidManifest.xml")
    text = text[:activity_end] + RATIONALE_FILTER.lstrip("\n") + text[activity_end:]

    application_end = text.find("</application>")
    if application_end == -1:
        fail("no </application> found in AndroidManifest.xml")
    after_application = "".join(
        f'\n    <uses-permission android:name="android.permission.health.{name}" tools:node="remove" />'
        for name in REMOVE_PERMISSIONS
    )
    after_application += (
        '\n    <queries>\n        <package android:name="com.google.android.apps.healthdata" />\n    </queries>'
    )
    text = (
        text[:application_end]
        + PERMISSION_USAGE_ALIAS.lstrip("\n")
        + "</application>"
        + after_application
        + text[application_end + len("</application>") :]
    )
    MANIFEST.write_text(text)
    print("manifest configured for Health Connect")


if __name__ == "__main__":
    if not MANIFEST.exists() or not VARIABLES.exists():
        fail("android/ project not found - run `cap add android` first")
    raise_min_sdk()
    patch_manifest()
