package com.tarematsu.news;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Minimal FileProvider substitute (no AndroidX dependency in the manual
 * build): serves downloaded update APKs from cacheDir/updates/ to the
 * system package installer, and chat attachment files the user tapped
 * to open from cacheDir/chat-attachments/, via granted content URIs.
 */
public class ApkProvider extends ContentProvider {
    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode)
            throws FileNotFoundException {
        String name = uri.getLastPathSegment();
        java.util.List<String> segments = uri.getPathSegments();
        if (name != null && segments.size() == 2
                && "chat-attachments".equals(segments.get(0))
                && name.matches("[A-Za-z0-9._-]+")
                && !name.contains("..")) {
            File file = new File(new File(
                    getContext().getCacheDir(), "chat-attachments"),
                    name);
            return ParcelFileDescriptor.open(file,
                    ParcelFileDescriptor.MODE_READ_ONLY);
        }
        if (name == null || !name.matches("News-[0-9]+\\.apk")) {
            throw new FileNotFoundException(String.valueOf(uri));
        }
        File file = new File(new File(getContext().getCacheDir(), "updates"),
                name);
        return ParcelFileDescriptor.open(file,
                ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public String getType(Uri uri) {
        String name = uri.getLastPathSegment();
        if (name != null && !name.endsWith(".apk")) {
            String ext = name.contains(".")
                    ? name.substring(name.lastIndexOf('.') + 1)
                            .toLowerCase(java.util.Locale.ROOT)
                    : "";
            String mime = android.webkit.MimeTypeMap
                    .getSingleton().getMimeTypeFromExtension(ext);
            return mime != null ? mime
                    : "application/octet-stream";
        }
        return "application/vnd.android.package-archive";
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection,
                        String[] selectionArgs, String sortOrder) {
        return null;
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection,
                      String[] selectionArgs) {
        return 0;
    }
}
