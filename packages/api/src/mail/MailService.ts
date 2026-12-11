import nodemailer from "nodemailer";
import { ENV } from "#api/env.ts";
import { ERRORS } from "#api/errors.ts";

type SendInput = { email: string; code: string };

const MailService = {
  async sendCode({ email, code }: SendInput) {
    const hostname = new URL(ENV.WEB_URL).hostname;
    const domain = hostname === "localhost" ? "localhost.test" : hostname;

    const transport = nodemailer.createTransport(ENV.SMTP_URI, {
      from: ENV.SMTP_FROM ?? `no-reply@${domain}`,
      disableFileAccess: true,
      disableUrlAccess: true,
    });

    try {
      const result = await transport.sendMail({
        to: email,
        subject: "Your verification code",
        text: `Your verification code is ${code}. It expires within 10 minutes.`,
      });

      if (!result.accepted.length) throw ERRORS.EMAIL_DELIVERY_FAILED;
    } catch {
      throw ERRORS.EMAIL_DELIVERY_FAILED;
    } finally {
      transport.close();
    }
  },
};

export default MailService;
