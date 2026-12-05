import { Test, TestingModule } from '@nestjs/testing';
import * as nodemailer from 'nodemailer';

import { EmailService } from './email.service';

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

const mockCreateTransport = nodemailer.createTransport as jest.MockedFunction<typeof nodemailer.createTransport>;

describe('EmailService', () => {
  let service: EmailService;
  let mockSendMail: jest.Mock;
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSendMail = jest.fn().mockResolvedValue(undefined);
    mockCreateTransport.mockReturnValue({ sendMail: mockSendMail } as never);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('when SMTP is disabled (no host or port)', () => {
    beforeEach(async () => {
      delete process.env.SMTP_HOST;
      delete process.env.SMTP_PORT;
      const module: TestingModule = await Test.createTestingModule({
        providers: [EmailService],
      }).compile();

      service = module.get<EmailService>(EmailService);
    });

    it('should be defined', () => {
      expect(service).toBeDefined();
    });

    it('should return false from isEnabled', () => {
      expect(service.isEnabled()).toBe(false);
    });

    it('should return false from send without calling transporter', async () => {
      const result = await service.send({
        to: 'user@example.com',
        subject: 'Test',
        text: 'Body',
      });

      expect(result).toBe(false);
      expect(mockCreateTransport).not.toHaveBeenCalled();
    });

    it('should throw from sendOrThrow when SMTP is disabled', async () => {
      await expect(
        service.sendOrThrow({
          to: 'user@example.com',
          subject: 'Test',
          text: 'Body',
        }),
      ).rejects.toThrow('Email service is disabled: SMTP_HOST and SMTP_PORT not set');
      expect(mockSendMail).not.toHaveBeenCalled();
    });
  });

  describe('when SMTP is enabled', () => {
    beforeEach(async () => {
      process.env.SMTP_HOST = 'smtp.example.com';
      process.env.SMTP_PORT = '587';
      process.env.EMAIL_FROM = 'noreply@example.com';
      const module: TestingModule = await Test.createTestingModule({
        providers: [EmailService],
      }).compile();

      service = module.get<EmailService>(EmailService);
    });

    it('should be defined', () => {
      expect(service).toBeDefined();
    });

    it('should return true from isEnabled', () => {
      expect(service.isEnabled()).toBe(true);
    });

    it('should create transporter without auth when SMTP_USER and SMTP_PASSWORD are not set', () => {
      expect(mockCreateTransport).toHaveBeenCalledWith(
        expect.objectContaining({
          host: 'smtp.example.com',
          port: 587,
          secure: false,
          ignoreTLS: true,
          requireTLS: false,
        }),
      );
      expect(mockCreateTransport).not.toHaveBeenCalledWith(expect.objectContaining({ auth: expect.anything() }));
    });

    it('should send email successfully', async () => {
      const result = await service.send({
        to: 'recipient@example.com',
        subject: 'Test Subject',
        text: 'Plain text body',
      });

      expect(result).toBe(true);
      expect(mockSendMail).toHaveBeenCalledWith({
        from: 'noreply@example.com',
        to: 'recipient@example.com',
        subject: 'Test Subject',
        text: 'Plain text body',
        html: 'Plain text body',
      });
    });

    it('should use provided html when given', async () => {
      await service.send({
        to: 'recipient@example.com',
        subject: 'Test',
        text: 'Plain',
        html: '<p>HTML body</p>',
      });

      expect(mockSendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          html: '<p>HTML body</p>',
        }),
      );
    });

    it('should include attachments when provided', async () => {
      const attachment = { filename: 'invoice.pdf', content: Buffer.from('pdf') };

      await service.send({
        to: 'recipient@example.com',
        subject: 'Invoice',
        text: 'Please find your invoice attached.',
        attachments: [attachment],
      });

      expect(mockSendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          attachments: [attachment],
        }),
      );
    });

    it('should convert newlines to br when html not provided', async () => {
      await service.send({
        to: 'recipient@example.com',
        subject: 'Test',
        text: 'Line 1\nLine 2',
      });

      expect(mockSendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          html: 'Line 1<br>Line 2',
        }),
      );
    });

    it('should return false when sendMail throws', async () => {
      mockSendMail.mockRejectedValueOnce(new Error('SMTP error'));

      const result = await service.send({
        to: 'recipient@example.com',
        subject: 'Test',
        text: 'Body',
      });

      expect(result).toBe(false);
    });

    it('should succeed from sendOrThrow when enabled', async () => {
      await expect(
        service.sendOrThrow({
          to: 'recipient@example.com',
          subject: 'Test Subject',
          text: 'Plain text body',
        }),
      ).resolves.toBeUndefined();

      expect(mockSendMail).toHaveBeenCalledWith({
        from: 'noreply@example.com',
        to: 'recipient@example.com',
        subject: 'Test Subject',
        text: 'Plain text body',
        html: 'Plain text body',
      });
    });

    it('should throw from sendOrThrow when transporter fails', async () => {
      mockSendMail.mockRejectedValueOnce(new Error('SMTP error'));

      await expect(
        service.sendOrThrow({
          to: 'recipient@example.com',
          subject: 'Test',
          text: 'Body',
        }),
      ).rejects.toThrow('SMTP error');
    });
  });

  describe('when SMTP is enabled with authentication', () => {
    beforeEach(async () => {
      process.env.SMTP_HOST = 'smtp.example.com';
      process.env.SMTP_PORT = '465';
      process.env.SMTP_USER = 'smtp-user';
      process.env.SMTP_PASSWORD = 'smtp-secret';
      process.env.EMAIL_FROM = 'noreply@example.com';
      const module: TestingModule = await Test.createTestingModule({
        providers: [EmailService],
      }).compile();

      service = module.get<EmailService>(EmailService);
    });

    it('should create transporter with auth', () => {
      expect(mockCreateTransport).toHaveBeenCalledWith(
        expect.objectContaining({
          host: 'smtp.example.com',
          port: 465,
          secure: true,
          ignoreTLS: false,
          requireTLS: false,
          auth: { user: 'smtp-user', pass: 'smtp-secret' },
        }),
      );
    });

    it('should send email successfully', async () => {
      const result = await service.send({
        to: 'recipient@example.com',
        subject: 'Test',
        text: 'Body',
      });

      expect(result).toBe(true);
    });
  });

  describe('TLS policy', () => {
    beforeEach(() => {
      process.env = { ...originalEnv };
    });

    it('requires STARTTLS for authenticated SMTP on submission ports', () => {
      process.env.SMTP_HOST = 'smtp.example.com';
      process.env.SMTP_PORT = '587';
      process.env.SMTP_USER = 'smtp-user';
      process.env.SMTP_PASSWORD = 'smtp-secret';

      new EmailService();

      expect(mockCreateTransport).toHaveBeenCalledWith(
        expect.objectContaining({ port: 587, secure: false, requireTLS: true, ignoreTLS: false }),
      );
    });

    it('does not skip TLS for unauthenticated relays outside development / test', () => {
      process.env.SMTP_HOST = 'relay.internal';
      process.env.SMTP_PORT = '25';
      delete process.env.SMTP_USER;
      delete process.env.SMTP_PASSWORD;
      process.env.NODE_ENV = 'production';

      new EmailService();

      expect(mockCreateTransport).toHaveBeenCalledWith(
        expect.objectContaining({ port: 25, ignoreTLS: false, requireTLS: false }),
      );
    });

    it('treats an unset NODE_ENV as production for unauthenticated relays', () => {
      process.env.SMTP_HOST = 'relay.internal';
      process.env.SMTP_PORT = '25';
      delete process.env.SMTP_USER;
      delete process.env.SMTP_PASSWORD;
      delete process.env.NODE_ENV;
      delete process.env.JEST_WORKER_ID;

      new EmailService();

      expect(mockCreateTransport).toHaveBeenCalledWith(expect.objectContaining({ ignoreTLS: false }));
    });
  });

  describe('EMAIL_FROM default', () => {
    beforeEach(async () => {
      process.env.SMTP_HOST = 'smtp.example.com';
      process.env.SMTP_PORT = '1025';
      delete process.env.EMAIL_FROM;
      const module: TestingModule = await Test.createTestingModule({
        providers: [EmailService],
      }).compile();

      service = module.get<EmailService>(EmailService);
    });

    it('should use noreply@localhost when EMAIL_FROM not set', async () => {
      await service.send({
        to: 'user@example.com',
        subject: 'Test',
        text: 'Body',
      });
      expect(mockSendMail).toHaveBeenCalledWith(expect.objectContaining({ from: 'noreply@localhost' }));
    });
  });
});
