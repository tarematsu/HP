package com.tarematsu.news;

import static org.junit.Assert.*;
import android.content.Context;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class ChibiTtsTest {
    @Test public void cleansSpokenText() {
        assertEquals("やったね リンク", ChibiTts.cleanSpoken("[joy] **やったね** [リンク](https://x)"));
        assertEquals("a b", ChibiTts.cleanSpoken(" a\n\t b "));
        StringBuilder longText = new StringBuilder();
        for (int i = 0; i < 600; i++) longText.append('あ');
        assertEquals(500, ChibiTts.cleanSpoken(longText.toString()).length());
        assertEquals("", ChibiTts.cleanSpoken(" [joy]  \n "));
        assertEquals("", ChibiTts.cleanSpoken(null));
    }
    @Test public void timeoutHasBounds() {
        assertEquals(10_000, ChibiTts.timeoutMs(0));
        assertTrue(ChibiTts.timeoutMs(30) > ChibiTts.timeoutMs(0));
        assertEquals(90_000, ChibiTts.timeoutMs(10_000));
        assertTrue(ChibiTts.timeoutMs(-10) >= 10_000);
    }
    @Test public void pcmAndWavAreLittleEndian() {
        byte[] pcm = ChibiTts.pcm16(new float[] {-1f, 0f, 1f});
        assertArrayEquals(new byte[] {0, (byte)0x80, 0, 0, (byte)0xff, 0x7f}, pcm);
        byte[] wav = ChibiTts.wav(pcm, 24000);
        assertEquals("RIFF", new String(wav, 0, 4));
        assertEquals("WAVE", new String(wav, 8, 4));
        assertEquals("fmt ", new String(wav, 12, 4));
        assertEquals("data", new String(wav, 36, 4));
        assertEquals(0xc0, wav[24] & 0xff);
        assertEquals(0x5d, wav[25] & 0xff);
        assertEquals(16, wav[34] & 0xff);
        assertEquals(6, wav[40] & 0xff);
    }
    @Test public void togglePersistsAndStatusIsPrivate() {
        Context c = RuntimeEnvironment.getApplication();
        c.getSharedPreferences("chibi-tts", Context.MODE_PRIVATE).edit().clear().commit();
        assertTrue(ChibiTts.enabled(c));
        ChibiTts.setEnabled(c, false);
        assertFalse(ChibiTts.enabled(c));
        ChibiTts.setEnabled(c, true);
        assertTrue(ChibiTts.enabled(c));
        assertFalse(ChibiTts.statusText(c).isEmpty());
        assertFalse(ChibiTts.statusText(c).contains("http"));
    }
}
