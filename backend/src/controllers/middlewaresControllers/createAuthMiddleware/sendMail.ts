const { passwordVerfication } = require('@/emailTemplate/emailVerfication');
const { Resend } = require('resend');

const sendMail = async ({
  email,
  name,
  link,
  fromEmail,
  subject = 'Verify your email | Xenotrix Technologies',
}: {
  email: string;
  name: string;
  link: string;
  fromEmail: string;
  subject?: string;
  type?: string;
  emailToken?: string;
}) => {
  const apiKey = String(process.env.RESEND_API || '').trim();
  if (!apiKey) {
    throw new Error('RESEND_API is not configured.');
  }

  const resend = new Resend(apiKey);
  const { data, error } = await resend.emails.send({
    from: fromEmail,
    to: email,
    subject,
    html: passwordVerfication({ name, link }),
  });

  if (error) {
    throw new Error(error.message || 'Failed to send email via Resend.');
  }

  return data;
};

module.exports = sendMail;

export {};
