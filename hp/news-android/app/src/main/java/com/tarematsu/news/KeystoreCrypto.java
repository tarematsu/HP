package com.tarematsu.news;

import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * AES-GCM encryption with an Android Keystore key, shared by
 * the mail app password, the XXX novel history/cache, the
 * Kakuyomu reading position/history/cache and the assets
 * snapshot cache. Stored form is Base64(IV || ciphertext),
 * the same format the mail credentials have always used.
 * Keys never leave the Keystore; each caller uses its own
 * alias so wiping or invalidating one does not affect the
 * others.
 */
final class KeystoreCrypto {
    private KeystoreCrypto() {}

    /** Encrypt/decrypt pair; tests substitute a fake because
     *  the Android Keystore is unavailable on the JVM. */
    interface Encryptor {
        String encrypt(String plain) throws Exception;
        String decrypt(String encoded) throws Exception;
    }

    static Encryptor forAlias(String alias) {
        return new Encryptor() {
            @Override
            public String encrypt(String plain) throws Exception {
                return KeystoreCrypto.encrypt(alias, plain);
            }

            @Override
            public String decrypt(String encoded)
                    throws Exception {
                return KeystoreCrypto.decrypt(alias, encoded);
            }
        };
    }

    private static String stringPref(SharedPreferences prefs,
            String key) {
        // getString, not getAll: some prefs files hold large
        // encrypted caches (Kakuyomu rankings), and copying
        // the whole map per read made row-by-row decrypts
        // quadratic.
        try {
            String value = prefs.getString(key, "");
            return value == null ? "" : value;
        } catch (ClassCastException e) {
            return "";
        }
    }

    /**
     * Read a secret stored encrypted as "<key>Enc".
     * Pre-encryption plaintext under "<key>" is migrated on
     * first read and removed; if that encryption fails the
     * plaintext stays for a retry on the next launch instead
     * of losing the data. Undecryptable ciphertext (key
     * invalidated) reads as empty; the next save replaces it.
     */
    static String loadSecret(SharedPreferences prefs, String key,
            Encryptor crypto) {
        String encoded = stringPref(prefs, key + "Enc");
        if (!encoded.isEmpty()) {
            try {
                String plain = crypto.decrypt(encoded);
                // Plaintext and ciphertext coexisting (e.g. an
                // old version re-wrote the plain key): the
                // encrypted copy wins and plaintext is erased.
                if (prefs.contains(key)) {
                    prefs.edit().remove(key).apply();
                }
                return plain;
            } catch (Exception e) {
                return "";
            }
        }
        String legacy = stringPref(prefs, key);
        if (!legacy.isEmpty()) {
            saveSecret(prefs, key, legacy, crypto);
        }
        return legacy;
    }

    /** Write a secret encrypted; never falls back to
     *  plaintext. Returns false when encryption failed. */
    static boolean saveSecret(SharedPreferences prefs, String key,
            String plain, Encryptor crypto) {
        try {
            String encoded = crypto.encrypt(plain);
            prefs.edit()
                    .putString(key + "Enc", encoded)
                    .remove(key)
                    .apply();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    static String encrypt(String alias, String plain)
            throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        try {
            cipher.init(Cipher.ENCRYPT_MODE, keystoreKey(alias));
        } catch (android.security.keystore
                .KeyPermanentlyInvalidatedException e) {
            // Key permanently invalidated (lock-screen change
            // etc.): drop the alias and generate a fresh key
            // so saving again can recover without wiping app
            // data. Anything encrypted under the old key is
            // unrecoverable either way. Transient failures
            // must NOT delete the key and orphan all data.
            KeyStore store = KeyStore.getInstance(
                    "AndroidKeyStore");
            store.load(null);
            store.deleteEntry(alias);
            KEY_CACHE.remove(alias);
            cipher.init(Cipher.ENCRYPT_MODE, keystoreKey(alias));
        }
        byte[] iv = cipher.getIV();
        byte[] body = cipher.doFinal(
                plain.getBytes(StandardCharsets.UTF_8));
        byte[] joined = new byte[iv.length + body.length];
        System.arraycopy(iv, 0, joined, 0, iv.length);
        System.arraycopy(body, 0, joined, iv.length, body.length);
        return Base64.encodeToString(joined, Base64.NO_WRAP);
    }

    static String decrypt(String alias, String encoded)
            throws Exception {
        byte[] joined = Base64.decode(encoded, Base64.NO_WRAP);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, keystoreKey(alias),
                new GCMParameterSpec(128, joined, 0, 12));
        return new String(cipher.doFinal(joined, 12,
                joined.length - 12), StandardCharsets.UTF_8);
    }

    // SecretKey handles are cached per alias: resolving one
    // is a KeyStore load + getEntry IPC to the keystore
    // daemon, and bulk decrypts (mail/asset rows in the
    // store parse, Kakuyomu caches) paid it per row. The
    // handle itself never exposes key material.
    private static final java.util.concurrent.ConcurrentHashMap<
            String, SecretKey> KEY_CACHE =
            new java.util.concurrent.ConcurrentHashMap<>();

    private static SecretKey keystoreKey(String alias)
            throws Exception {
        SecretKey cached = KEY_CACHE.get(alias);
        if (cached != null) return cached;
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey key;
        if (store.containsAlias(alias)) {
            key = ((KeyStore.SecretKeyEntry) store.getEntry(
                    alias, null)).getSecretKey();
        } else {
            KeyGenerator generator = KeyGenerator.getInstance(
                    KeyProperties.KEY_ALGORITHM_AES,
                    "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(
                    alias,
                    KeyProperties.PURPOSE_ENCRYPT
                            | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(
                            KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build());
            key = generator.generateKey();
        }
        KEY_CACHE.put(alias, key);
        return key;
    }
}
