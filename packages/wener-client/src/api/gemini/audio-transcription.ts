import { z } from 'zod';

/** Native GenerationConfig and Live setup options. Keep legacy language hints in their original form. */
export const AudioTranscriptionConfig = z.looseObject({
	languageCodes: z.array(z.string()).optional(),
	languageAuto: z.looseObject({}).optional(),
	languageHints: z.looseObject({ languageCodes: z.array(z.string()) }).optional(),
	customVocabulary: z.array(z.string()).optional(),
	adaptationPhrases: z.array(z.string()).optional(),
	wordTimestamp: z.boolean().optional(),
	diarization: z.boolean().optional(),
	sourceText: z.string().optional().describe('Original text for voice editing'),
	mode: z.string().optional().describe('Transcription mode, such as VERBATIM or SMART'),
});

const WordInfo = z.looseObject({
	word: z.string(),
	startOffset: z.string().optional().describe('Start time relative to the audio, as a duration string'),
	endOffset: z.string().optional().describe('End time relative to the audio, as a duration string'),
});

/** A Part contains a transcript with text, unlike a partial Live server transcription. */
export const AudioTranscription = z.looseObject({
	text: z.string(),
	languageCode: z.string().optional(),
	speakerLabel: z.string().optional(),
	words: z.array(WordInfo).optional(),
});
