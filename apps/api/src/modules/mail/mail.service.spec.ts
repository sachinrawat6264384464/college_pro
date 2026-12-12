import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Transporter } from 'nodemailer';
import { MailModule } from './mail.module';
import { MailService } from './mail.service';
import { ConsoleMailTransport } from './transports/console-mail.transport';
import { SmtpMailTransport } from './transports/smtp-mail.transport';

describe('MailService & Transports', () => {
  it('captures messages in dev outbox when ConsoleMailTransport runs in test/development', async () => {
    const transport = new ConsoleMailTransport('test');
    const config = new ConfigService({
      SMTP_FROM: 'noreply@college.edu',
      APP_WEB_URL: 'http://localhost:3000',
    });
    const service = new MailService(transport, config);

    const resetResult = await service.sendPasswordResetEmail({
      to: 'student@college.edu',
      recipientName: 'Riya Sharma',
      resetToken: 'raw-reset-token-123',
      expiresInMinutes: 15,
    });

    expect(resetResult.delivered).toBe(true);
    expect(resetResult.transport).toBe('console');
    expect(resetResult.messageId).toBeTruthy();

    const outbox = service.getDevOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.to).toBe('student@college.edu');
    expect(outbox[0]?.text).toContain('raw-reset-token-123');

    service.clearDevOutbox();
    expect(service.getDevOutbox()).toHaveLength(0);
  });

  it('does not retain dev outbox entries when ConsoleMailTransport is initialized in production', async () => {
    const transport = new ConsoleMailTransport('production');
    const config = new ConfigService({
      SMTP_FROM: 'noreply@college.edu',
      APP_WEB_URL: 'https://portal.college.edu',
    });
    const service = new MailService(transport, config);

    await service.sendWorkflowNotificationEmail({
      to: 'student@college.edu',
      recipientName: 'Kabir',
      title: 'Correction Requested',
      message: 'Please upload a clearer scan.',
      statusLabel: 'CHANGES_REQUESTED',
    });

    expect(service.getDevOutbox()).toHaveLength(0);
  });

  it('SmtpMailTransport delivers and handles transport errors gracefully without throwing', async () => {
    const mockSendMail = jest
      .fn()
      .mockResolvedValueOnce({ messageId: '<smtp-msg-1@college.edu>' })
      .mockRejectedValueOnce(new Error('Connection refused'));

    const smtpTransport = new SmtpMailTransport(
      { host: 'smtp.college.edu', port: 587, secure: false },
      { sendMail: mockSendMail } as unknown as Transporter,
    );

    const ok = await smtpTransport.send({
      from: 'noreply@college.edu',
      to: 'user@college.edu',
      subject: 'Test',
      text: 'Hello',
      html: '<p>Hello</p>',
    });
    expect(ok).toEqual({
      delivered: true,
      transport: 'smtp',
      messageId: '<smtp-msg-1@college.edu>',
    });

    const failed = await smtpTransport.send({
      from: 'noreply@college.edu',
      to: 'user@college.edu',
      subject: 'Test',
      text: 'Hello',
      html: '<p>Hello</p>',
    });
    expect(failed).toEqual({
      delivered: false,
      transport: 'smtp',
      errorMessage: 'Connection refused',
    });
  });

  it('wires MailModule cleanly via NestJS DI using console mode', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [MailModule],
    })
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService({
          MAIL_TRANSPORT: 'console',
          NODE_ENV: 'test',
          SMTP_FROM: 'noreply@college.edu',
          APP_WEB_URL: 'http://localhost:3000',
        }),
      )
      .compile();

    const mailService = moduleRef.get(MailService);
    const res = await mailService.sendWorkflowNotificationEmail({
      to: 'coord@college.edu',
      recipientName: 'Coordinator',
      title: 'New Submission',
      message: 'A student submitted an achievement.',
    });

    expect(res.delivered).toBe(true);
    expect(res.transport).toBe('console');
  });
});
