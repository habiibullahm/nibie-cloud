import { describe, expect, it, vi } from 'vitest';
import { createMailer, MailSendError, type TransportFactoryInput } from '../../src/modules/billing/mailer.js';
import { createLogger } from '../../src/shared/logger.js';

const logger = createLogger({ level: 'silent' });
const mail = { host: 'smtp.example.test', port: 465, user: 'smtp-user', pass: 'smtp-pass-secret', from: 'no-reply@example.test' };
const msg = { to: 'a@example.test', subject: 's', text: 't' };

describe('createMailer SMTP acceptance', () => {
  it('treats an empty accepted list or a rejected recipient as a failed send', async () => {
    const rejectedAll = createMailer(mail, logger, () => ({ sendMail: vi.fn(async () => ({ accepted: [], rejected: ['a@example.test'], messageId: 'x' })) }));
    await expect(rejectedAll.send(msg)).rejects.toBeInstanceOf(MailSendError);

    const rejectedOne = createMailer(mail, logger, () => ({ sendMail: vi.fn(async () => ({ accepted: ['a@example.test'], rejected: ['a@example.test'], messageId: 'x' })) }));
    await expect(rejectedOne.send(msg)).rejects.toBeInstanceOf(MailSendError);

    const acceptedEmpty = createMailer(mail, logger, () => ({ sendMail: vi.fn(async () => ({ accepted: [], rejected: [], messageId: 'x' })) }));
    await expect(acceptedEmpty.send(msg)).rejects.toBeInstanceOf(MailSendError);
  });

  it('reports the provider message id to the caller without leaking the callback to the transport', async () => {
    const sendMail = vi.fn(async (_m: object) => ({ accepted: ['a@example.test'], rejected: [], messageId: '<abc@smtp.example.test>' }));
    const m = createMailer(mail, logger, () => ({ sendMail }));
    const seen: Array<string | null> = [];
    await expect(m.send({ ...msg, onAccepted: (info) => { seen.push(info.messageId); } })).resolves.toBeUndefined();
    expect(seen).toEqual(['<abc@smtp.example.test>']);
    expect(sendMail.mock.calls[0]![0]).not.toHaveProperty('onAccepted');
  });

  it('still accepts a transport answer without accepted/rejected details', async () => {
    const m = createMailer(mail, logger, () => ({ sendMail: vi.fn(async () => ({})) }));
    await expect(m.send(msg)).resolves.toBeUndefined();
  });
});
