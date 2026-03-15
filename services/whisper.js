const OpenAI = require("openai");
const fs = require("fs");

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

/**
 * Transcribe audio file using OpenAI Whisper API
 * @param {string} audioPath - Path to the audio file
 * @returns {Promise<Object>} - Transcription result with text and segments
 */
async function transcribeAudio(audioPath) {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY environment variable is not set");
  }

  const audioFile = fs.createReadStream(audioPath);

  try {
    // Use Whisper API with Korean language setting
    const transcription = await openai.audio.transcriptions.create({
      file: audioFile,
      model: "whisper-1",
      language: "ko", // Korean
      response_format: "verbose_json", // Get detailed response with timestamps
    });

    return {
      text: transcription.text,
      language: transcription.language,
      duration: transcription.duration,
      segments: transcription.segments?.map((segment) => ({
        start: segment.start,
        end: segment.end,
        text: segment.text,
      })) || [],
    };
  } catch (error) {
    console.error("Whisper API error:", error);
    throw new Error(`Transcription failed: ${error.message}`);
  }
}

module.exports = { transcribeAudio };
