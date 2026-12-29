import nodemailer from 'nodemailer';

export function mailConfigured() {
  return !!(process.env.EMAIL_USER && process.env.EMAIL_PASSWORD && process.env.APP_BASE_URL);
}
export async function sendMail(address: string, subject: string, text: string) {
  if (!mailConfigured()) throw new Error('Email configuration is incomplete');
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com', port: Number(process.env.SMTP_PORT || 465),
    secure: (process.env.SMTP_SECURE || 'true') === 'true',
    auth: { user: process.env.EMAIL_USER!, pass: process.env.EMAIL_PASSWORD! },
  });
  await transport.sendMail({ from: process.env.EMAIL_FROM || process.env.EMAIL_USER, to: address, subject, text });
}
export function appLink(path: string) {
  return new URL(path, process.env.APP_BASE_URL!.replace(/\/?$/, '/'));
}
