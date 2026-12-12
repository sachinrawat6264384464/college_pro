import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MailService } from './mail.service';
import { MAIL_TRANSPORT_ADAPTER, type MailTransportMode } from './mail.types';
import { ConsoleMailTransport } from './transports/console-mail.transport';
import { SmtpMailTransport } from './transports/smtp-mail.transport';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: MAIL_TRANSPORT_ADAPTER,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const mode = configService.get<MailTransportMode>('MAIL_TRANSPORT', 'console');
        if (mode === 'smtp') {
          return new SmtpMailTransport({
            host: configService.getOrThrow<string>('SMTP_HOST'),
            port: configService.get<number>('SMTP_PORT', 587),
            secure: configService.get<boolean>('SMTP_SECURE', false),
            user: configService.get<string>('SMTP_USER'),
            pass: configService.get<string>('SMTP_PASS'),
          });
        }
        const nodeEnv = configService.get<string>('NODE_ENV', 'development');
        return new ConsoleMailTransport(nodeEnv);
      },
    },
    MailService,
  ],
  exports: [MailService],
})
export class MailModule {}
