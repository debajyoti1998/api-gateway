import { Global, Module } from '@nestjs/common';
import { EncryptionService } from './encryption.service';
import { MailerService } from './mailer.service';

/**
 * Global module for cross-cutting services (encryption, email) so other modules
 * can inject them without re-declaring providers.
 */
@Global()
@Module({
  providers: [EncryptionService, MailerService],
  exports: [EncryptionService, MailerService],
})
export class CommonModule {}
