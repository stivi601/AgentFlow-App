import * as ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import ffmpeg from 'fluent-ffmpeg';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';

ffmpeg.setFfmpegPath(ffmpegInstaller.path);

export interface AudioChunk {
    index: number;
    filePath: string;
}

export const splitAudio = (
    inputPath: string,
    outputDir: string,
    chunkDurationSeconds: number = 600, // 10 minutes
    overlapSeconds: number = 2
): Promise<AudioChunk[]> => {
    return new Promise((resolve, reject) => {
        // Note: To truly split with overlap using ffmpeg without re-encoding is tricky, 
        // segment muxer is the best bet, but it doesn't do overlap easily.
        // For simplicity and speed in a serverless environment, we'll use the segment muxer.
        // It's very fast because it just copies the stream (-c copy).
        const basename = randomUUID();
        const outputPath = path.join(outputDir, `${basename}_%03d.m4a`);

        ffmpeg(inputPath)
            .outputOptions([
                '-f segment',
                `-segment_time ${chunkDurationSeconds}`,
                '-c copy',
            ])
            .output(outputPath)
            .on('end', () => {
                // Find all generated chunks
                fs.readdir(outputDir, (err, files) => {
                    if (err) return reject(err);
                    const chunkFiles = files
                        .filter((f) => f.startsWith(basename))
                        .sort()
                        .map((f, i) => ({
                            index: i,
                            filePath: path.join(outputDir, f),
                        }));
                    resolve(chunkFiles);
                });
            })
            .on('error', (err: Error) => {
                console.error('Error during audio split:', err);
                reject(err);
            })
            .run();
    });
};
