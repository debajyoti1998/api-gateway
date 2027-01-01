import { Injectable, Logger } from '@nestjs/common';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/**
 * Pluggable email sender. The default implementation logs the message to the
 * server console (fine for development) — in production, swap `send()` for a
 * real provider (Resend, SendGrid, SES, SMTP) without changing any callers.
 */
@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);

  async send(mail: Mail): Promise<void> {
    // TODO: replace with a real provider in production.
    this.logger.log(
      `[email] to=${mail.to} subject="${mail.subject}"\n${mail.text}`,
    );
  }
}
