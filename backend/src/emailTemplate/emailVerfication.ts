function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

module.exports.passwordVerfication = ({
  title = 'Reset your Password',
  name = '',
  link = '',
}: {
  title?: string;
  name?: string;
  link?: string;
}) => {
  const safeTitle = escapeHtml(title);
  const safeName = escapeHtml(name);
  const safeLink = escapeHtml(link);

  return `
    <div>
        <head data-id="__react-email-head">
            <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
            <title>${safeTitle}</title>
        </head>
        <div id="__react-email-preview" style="display:none;overflow:hidden;line-height:1px;opacity:0;max-height:0;max-width:0">${safeTitle}</div>
        <body data-id="__react-email-body">
            <h2 data-id="react-email-heading">${safeTitle}</h2>
            <hr data-id="react-email-hr" style="width:100%;border:none;border-top:1px solid #eaeaea" />
            <p data-id="react-email-text" style="font-size:14px;line-height:24px;margin:16px 0">Hello ${safeName},</p>
            <p data-id="react-email-text" style="font-size:14px;line-height:24px;margin:16px 0">We have received a request to reset the password for your account on Xenotrix Technologies. To proceed with the password reset, please click on the link provided below (expires in 30 minutes):</p>
            <p data-id="react-email-text" style="font-size:14px;line-height:24px;margin:16px 0"><a href="${safeLink}">${safeLink}</a></p>
        </body>
    </div>
    `;
};

export {};
