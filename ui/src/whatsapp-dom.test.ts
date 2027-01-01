import { describe, expect, test } from 'bun:test';
import { t } from './i18n';
import { isTranslatableText, normalizeContactKey, simpleHash } from './whatsapp-dom';

describe('isTranslatableText', () => {
  test('accepts English, Tamil, Sinhala, Arabic, and mixed messages', () => {
    expect(isTranslatableText('Hello, I would like to know more about your products.')).toBe(true);
    expect(isTranslatableText('வணக்கம், நீல நிற சபையர் கிடைக்குமா?')).toBe(true);
    expect(isTranslatableText('ආයුබෝවන්, මිල කීයද?')).toBe(true);
    expect(isTranslatableText('مرحبا كيف حالك')).toBe(true);
    expect(isTranslatableText('Price is $250 for 2ct sapphire 💎')).toBe(true);
  });

  test('skips URLs, emojis, timestamps, numbers, and system placeholders', () => {
    expect(isTranslatableText('')).toBe(false);
    expect(isTranslatableText('10:42 AM')).toBe(false);
    expect(isTranslatableText('23:15')).toBe(false);
    expect(isTranslatableText('https://example.com/item?id=123')).toBe(false);
    expect(isTranslatableText('👍🔥❤️')).toBe(false);
    expect(isTranslatableText('+94 77 123 4567')).toBe(false);
    expect(isTranslatableText('This message was deleted')).toBe(false);
    expect(isTranslatableText('Missed voice call')).toBe(false);
  });
});

describe('helpers', () => {
  test('normalizeContactKey normalizes case and spaces', () => {
    expect(normalizeContactKey('  Ahmed   Supplier ')).toBe('ahmed supplier');
  });

  test('simpleHash detects edits', () => {
    expect(simpleHash('Hello world')).not.toBe(simpleHash('Hello world!'));
    expect(simpleHash('Same')).toBe(simpleHash('Same'));
  });

  test('i18n supports English, Tamil, and Bilingual', () => {
    expect(t('en', 'translate')).toBe('Translate');
    expect(t('ta', 'translate')).toBe('மொழிபெயர்');
    expect(t('bi', 'translate')).toBe('Translate · மொழிபெயர்');
  });
});
