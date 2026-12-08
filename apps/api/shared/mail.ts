import type { SendMailOptions } from 'nodemailer';
import nodemailer from 'nodemailer';
import logger from './logger';

/**
 * Authentication mail delivery.
 *
 * With SMTP_HOST configured, mail goes through nodemailer (Mailpit in
 * development). Without it, development logs the message and its links so a
 * fresh checkout works offline; production refuses to silently drop mail.
 * Sensitive messages (one-time codes) are never written to the log.
 */
export type MailMessage = SendMailOptions;

export interface SendMailOptionsExtra {
  /** Omit message bodies from logs. Required for one-time codes. */
  sensitive?: boolean;
}

export async function sendMail(message: MailMessage, options: SendMailOptionsExtra = {}): Promise<void> {
  const from =
    process.env.EMAIL_FROM || 'Nabdew <no-reply@nabdew.local>';

  if (!process.env.SMTP_HOST) {
    if (process.env.NODE_ENV === 'production' || options.sensitive) {
      throw new Error('SMTP_HOST is required to deliver authentication email');
    }
    logger.warn('SMTP_HOST is unset — authentication email was logged instead', {
      to: message.to,
      subject: message.subject,
      text: message.text
    });
    return;
  }

  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 1026),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' }
      : undefined
  });

  await transport.sendMail({ from, ...message });
}
