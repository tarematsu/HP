package com.tarematsu.news;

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
 * the mail app password and the XXX novel history/cache.
 * Stored form is Base64(IV || ciphertext), the same format
 * the mail credentials have always used. Keys never leave
 * the Keystore; each caller uses its own alias so wiping or
 * invalidating one does not affect the other.
 */
final class KeystoreCrypto {
    private KeystoreCrypto() {}

    static String encrypt(String alias, String plain)
            throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        try {
            cipher.init(Cipher.ENCRYPT_MODE, keystoreKey(alias));
        } catch (Exception e) {
            // Key permanently invalidated (lock-screen change
            // etc.): drop the alias and generate a fresh key
            // so saving again can recover without wiping app
            // data. Anything encrypted under the old key is
            // unrecoverable either way.
            KeyStore store = KeyStore.getInstance(
                    "AndroidKeyStore");
            store.load(null);
            store.deleteEntry(alias);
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

    private static SecretKey keystoreKey(String alias)
            throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(alias)) {
            return ((KeyStore.SecretKeyEntry) store.getEntry(
                    alias, null)).getSecretKey();
        }
        KeyGenerator generator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(
                alias,
                KeyProperties.PURPOSE_ENCRYPT
                        | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(
                        KeyProperties.ENCRYPTION_PADDING_NONE)
                .build());
        return generator.generateKey();
    }
}
