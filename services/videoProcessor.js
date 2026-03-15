const ffmpeg = require("fluent-ffmpeg");
const axios = require("axios");
const fs = require("fs");
const path = require("path");
const { transcribeAudio } = require("./whisper");

/**
 * Download video from URL
 */
async function downloadVideo(url, outputPath) {
  const response = await axios({
    method: "GET",
    url: url,
    responseType: "stream",
  });

  const writer = fs.createWriteStream(outputPath);
  response.data.pipe(writer);

  return new Promise((resolve, reject) => {
    writer.on("finish", resolve);
    writer.on("error", reject);
  });
}

/**
 * Get video metadata using ffprobe
 */
function getVideoMetadata(videoPath) {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(videoPath, (err, metadata) => {
      if (err) {
        reject(err);
        return;
      }

      const videoStream = metadata.streams.find((s) => s.codec_type === "video");
      const audioStream = metadata.streams.find((s) => s.codec_type === "audio");

      resolve({
        duration: metadata.format.duration,
        width: videoStream?.width,
        height: videoStream?.height,
        fps: videoStream?.r_frame_rate,
        hasAudio: !!audioStream,
        format: metadata.format.format_name,
      });
    });
  });
}

/**
 * Extract frames from video at 2-second intervals
 */
function extractFrames(videoPath, outputDir, interval = 2) {
  return new Promise((resolve, reject) => {
    const framesDir = path.join(outputDir, "frames");
    fs.mkdirSync(framesDir, { recursive: true });

    ffmpeg(videoPath)
      .outputOptions([
        `-vf fps=1/${interval}`, // Extract 1 frame every N seconds
        "-q:v 2", // High quality JPEG
      ])
      .output(path.join(framesDir, "frame_%04d.jpg"))
      .on("end", () => {
        // Read extracted frames
        const frames = fs.readdirSync(framesDir)
          .filter((f) => f.endsWith(".jpg"))
          .sort()
          .map((filename, index) => {
            const filePath = path.join(framesDir, filename);
            const data = fs.readFileSync(filePath);
            return {
              index,
              timestamp: index * interval,
              base64: data.toString("base64"),
            };
          });

        resolve(frames);
      })
      .on("error", (err) => {
        reject(err);
      })
      .run();
  });
}

/**
 * Extract audio from video
 */
function extractAudio(videoPath, outputPath) {
  return new Promise((resolve, reject) => {
    ffmpeg(videoPath)
      .outputOptions([
        "-vn", // No video
        "-acodec pcm_s16le", // PCM format for better compatibility
        "-ar 16000", // 16kHz sample rate (optimal for Whisper)
        "-ac 1", // Mono
      ])
      .output(outputPath)
      .on("end", () => {
        resolve(outputPath);
      })
      .on("error", (err) => {
        // Audio extraction might fail if video has no audio
        if (err.message.includes("does not contain any stream")) {
          resolve(null);
        } else {
          reject(err);
        }
      })
      .run();
  });
}

/**
 * Main video processing function
 */
async function processVideo(videoUrl, jobDir, jobId) {
  const videoPath = path.join(jobDir, "video.mp4");
  const audioPath = path.join(jobDir, "audio.wav");

  console.log(`[${jobId}] Downloading video...`);
  await downloadVideo(videoUrl, videoPath);

  console.log(`[${jobId}] Getting video metadata...`);
  const metadata = await getVideoMetadata(videoPath);
  console.log(`[${jobId}] Video duration: ${metadata.duration}s`);

  console.log(`[${jobId}] Extracting frames (2s intervals)...`);
  const frames = await extractFrames(videoPath, jobDir, 2);
  console.log(`[${jobId}] Extracted ${frames.length} frames`);

  let transcript = null;
  if (metadata.hasAudio) {
    console.log(`[${jobId}] Extracting audio...`);
    const extractedAudioPath = await extractAudio(videoPath, audioPath);

    if (extractedAudioPath && fs.existsSync(extractedAudioPath)) {
      console.log(`[${jobId}] Transcribing audio with Whisper...`);
      transcript = await transcribeAudio(extractedAudioPath);
      console.log(`[${jobId}] Transcription completed`);
    }
  } else {
    console.log(`[${jobId}] No audio track found`);
  }

  return {
    metadata,
    frames,
    transcript,
  };
}

module.exports = { processVideo };
