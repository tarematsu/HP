package com.tarematsu.news;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;

import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

/**
 * Irodori on-device synthesis: chunk prompt parsing
 * and the irodori-only decision. Engine/model
 * presence is injected as booleans so the decision
 * table is tested without a 1.65 GB model or the
 * native engine; synthesis itself is device-only.
 */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class IrodoriTtsTest {

    private static JSONObject chunk(String json)
            throws Exception {
        return new JSONObject(json);
    }

    @Test
    public void parsesFullPrompt() throws Exception {
        IrodoriTts.Prompt prompt = IrodoriTts.parsePrompt(
                chunk("{\"id\":\"m1\",\"idx\":0,"
                        + "\"text\":\"やったね\","
                        + "\"irodori\":{"
                        + "\"emotion\":\"joy\","
                        + "\"intensity\":0.8,"
                        + "\"style_caption\":\"明るく弾むように\","
                        + "\"tagged_text\":\"[joy] やったね！\","
                        + "\"speed_delta\":0.1}}"));
        assertNotNull(prompt);
        assertEquals("[joy] やったね！", prompt.taggedText);
        assertEquals("明るく弾むように", prompt.styleCaption);
        assertEquals("joy", prompt.emotion);
        assertEquals(0.8, prompt.intensity, 0.001);
        assertEquals(1.1, prompt.speed, 0.001);
    }

    @Test
    public void missingIrodoriFieldNeedsPlainPrompt()
            throws Exception {
        assertNull(IrodoriTts.parsePrompt(chunk(
                "{\"id\":\"m1\",\"idx\":0,"
                        + "\"text\":\"こんにちは\"}")));
        assertNull(IrodoriTts.parsePrompt(null));
        assertNull(IrodoriTts.parsePrompt(chunk(
                "{\"text\":\"x\",\"irodori\":null}")));
    }

    @Test
    public void taggedTextFallsBackToChunkText()
            throws Exception {
        IrodoriTts.Prompt prompt = IrodoriTts.parsePrompt(
                chunk("{\"text\":\"ただいま\","
                        + "\"irodori\":{\"emotion\":\"calm\"}}"));
        assertNotNull(prompt);
        assertEquals("ただいま", prompt.taggedText);
        assertEquals("", prompt.styleCaption);
        assertEquals(1.0, prompt.speed, 0.001);
        // No text anywhere: unusable, silent.
        assertNull(IrodoriTts.parsePrompt(chunk(
                "{\"text\":\"\",\"irodori\":{}}")));
    }

    @Test
    public void clampsSpeedAndIntensity() throws Exception {
        IrodoriTts.Prompt fast = IrodoriTts.parsePrompt(
                chunk("{\"text\":\"x\",\"irodori\":{"
                        + "\"speed_delta\":5,"
                        + "\"intensity\":3}}"));
        assertEquals(2.0, fast.speed, 0.001);
        assertEquals(1.0, fast.intensity, 0.001);
        IrodoriTts.Prompt slow = IrodoriTts.parsePrompt(
                chunk("{\"text\":\"x\",\"irodori\":{"
                        + "\"speed_delta\":-5,"
                        + "\"intensity\":-1}}"));
        assertEquals(0.5, slow.speed, 0.001);
        assertEquals(0.0, slow.intensity, 0.001);
        assertEquals(1.0, IrodoriTts.clampSpeed(
                Double.NaN), 0.001);
    }

    @Test
    public void capsLongTextAndCaption() throws Exception {
        StringBuilder longText = new StringBuilder();
        for (int i = 0; i < 600; i++) longText.append("あ");
        JSONObject irodori = new JSONObject()
                .put("tagged_text", longText.toString())
                .put("style_caption", longText.toString());
        IrodoriTts.Prompt prompt = IrodoriTts.parsePrompt(
                new JSONObject().put("text", "x")
                        .put("irodori", irodori));
        assertNotNull(prompt);
        assertEquals(500, prompt.taggedText.length());
        assertEquals(500, prompt.styleCaption.length());
    }

    @Test
    public void irodoriOnlyDecisionTable() {
        // Only toggle + engine + model synthesizes on
        // device; every other combination is silence
        // (irodori-only-v1: no fallback voice).
        assertTrue(IrodoriTts.shouldSynthesize(
                true, true, true));
        assertFalse(IrodoriTts.shouldSynthesize(
                false, true, true));
        assertFalse(IrodoriTts.shouldSynthesize(
                true, false, true));
        assertFalse(IrodoriTts.shouldSynthesize(
                true, true, false));
        // A plan-less sentence still gets a calm
        // Irodori prompt; empty text gets none.
        assertNotNull(IrodoriTts.plainPrompt("こんにちは"));
        assertEquals("calm",
                IrodoriTts.plainPrompt("x").emotion);
        assertNull(IrodoriTts.plainPrompt("  "));
        assertNull(IrodoriTts.plainPrompt(null));
    }

    @Test
    public void timeoutScalesWithLengthAndCaps() {
        assertEquals(10_000, IrodoriTts.timeoutMs(0));
        assertEquals(11_000, IrodoriTts.timeoutMs(20));
        assertEquals(20_000, IrodoriTts.timeoutMs(200));
        assertEquals(20_000, IrodoriTts.timeoutMs(10_000));
    }

    @Test
    public void voiceTmpNameEndsInGguf() {
        // irodori-voice-v1: the engine rejects a voice
        // output name without the .gguf suffix.
        assertEquals("voice-h7n5b.gguf",
                IrodoriTts.voiceFileName());
        assertTrue(IrodoriTts.voiceTmpName()
                .endsWith(".gguf"));
        assertFalse(IrodoriTts.voiceFileName()
                .equals(IrodoriTts.voiceTmpName()));
        assertEquals("error: bad <path> here",
                IrodoriTts.engineTail(
                        "loading\nerror: bad /data/x/y here\n"));
        assertEquals("", IrodoriTts.engineTail(" \n"));
        assertEquals("", IrodoriTts.engineTail(null));
    }

    @Test
    public void richIntensityReachesSynthesis() {
        // irodori-rich-v1: intensity was parsed and
        // ignored; caption and speed now scale with it.
        IrodoriTts.Prompt strong = new IrodoriTts.Prompt(
                "[joy]やったね！", "明るく弾むように話す。",
                1.08, "joy", 1.0);
        assertTrue(IrodoriTts.effectiveCaption(strong)
                .contains("感情を強く豊かに"));
        assertEquals(1.104,
                IrodoriTts.effectiveSpeed(strong), 0.001);
        IrodoriTts.Prompt sleepy = new IrodoriTts.Prompt(
                "[sleepy]おやすみ。", "ゆっくり囁く。",
                0.88, "sleepy", 1.0);
        assertEquals(0.844,
                IrodoriTts.effectiveSpeed(sleepy), 0.001);
        // Bridge v2 captions already carry strength;
        // never stack a second phrase.
        IrodoriTts.Prompt bridged = new IrodoriTts.Prompt(
                "[love]大好き。", "感情を豊かに表す。",
                0.95, "love", 0.9);
        assertEquals("感情を豊かに表す。",
                IrodoriTts.effectiveCaption(bridged));
        // Empty caption still yields instructions.
        IrodoriTts.Prompt bare = new IrodoriTts.Prompt(
                "ただいま", "", 1.0, "calm", 0.55);
        assertTrue(IrodoriTts.effectiveCaption(bare)
                .contains("笑み"));
        // Plan-less and test prompts are expressive.
        assertTrue(IrodoriTts.plainPrompt("こんにちは")
                .taggedText.contains("expressive"));
        assertTrue(IrodoriTts.testPrompt().intensity
                >= 0.9);
    }

    @Test
    public void progressPercentBounds() {
        assertEquals(0, IrodoriTts.progressPercent(
                0, IrodoriTts.MODEL_BYTES));
        assertEquals(50, IrodoriTts.progressPercent(
                IrodoriTts.MODEL_BYTES / 2,
                IrodoriTts.MODEL_BYTES));
        assertEquals(100, IrodoriTts.progressPercent(
                IrodoriTts.MODEL_BYTES * 2,
                IrodoriTts.MODEL_BYTES));
    }

    @Test
    public void defaultsOnAndModelMissingWithoutFile() {
        Context context = RuntimeEnvironment.getApplication();
        // Default ON, but no model in the test sandbox:
        // unavailable, so read-aloud stays silent.
        assertTrue(IrodoriTts.enabled(context));
        assertFalse(IrodoriTts.modelReady(context));
        assertFalse(IrodoriTts.available(context));
        assertEquals(IrodoriTts.ModelState.MISSING,
                IrodoriTts.modelState(context));
        // No engine in the test sandbox either: status
        // names the missing engine (irodori-cpu-apk-v1)
        // instead of only the missing model.
        assertFalse(IrodoriTts.enginePresent(context));
        assertTrue(IrodoriTts.statusText(context)
                .contains("未同梱"));
        // Status never leaks a URL.
        assertFalse(IrodoriTts.statusText(context)
                .contains("http"));
        IrodoriTts.setEnabled(context, false);
        assertFalse(IrodoriTts.enabled(context));
        IrodoriTts.setEnabled(context, true);
        assertTrue(IrodoriTts.enabled(context));
    }

    @Test
    public void testPromptIsUsable() {
        // Settings test phrase rides the same prompt
        // shape as a bridge chunk.
        IrodoriTts.Prompt prompt = IrodoriTts.testPrompt();
        assertNotNull(prompt);
        assertTrue(prompt.taggedText.contains("読み上げテスト"));
        assertFalse(prompt.styleCaption.isEmpty());
        assertEquals(0.99, prompt.speed, 0.001);
        assertTrue(prompt.taggedText
                .contains("very expressive"));
    }

    @Test
    public void synthesizeWithoutModelReturnsNull()
            throws Exception {
        Context context = RuntimeEnvironment.getApplication();
        IrodoriTts.Prompt prompt = IrodoriTts.parsePrompt(
                chunk("{\"text\":\"こんにちは\","
                        + "\"irodori\":{}}"));
        assertNull(IrodoriTts.synthesize(context, prompt,
                System.currentTimeMillis() + 20_000));
        assertNull(IrodoriTts.synthesize(context, null,
                System.currentTimeMillis() + 20_000));
    }
}
