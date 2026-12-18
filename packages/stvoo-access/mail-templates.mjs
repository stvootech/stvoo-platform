export function createAccountMailTemplates({ getAppBranding, DEFAULT_APP_BRANDING, PRODUCT_INITIALS = 'S', crmTitle, displayDateTimeValue, appUrl, resetUrl, sendMail, reportEmailAttempt }) {
    function escapeHtml(value) {
        return value
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#39;");
    }
    function brandingLogo(branding) {
        return branding.logoDataUrl
            ? `<img src="cid:crm-branding-logo" width="32" height="32" alt="${escapeHtml(branding.name)}" style="display:block;width:32px;height:32px;margin:0 auto;border:0;object-fit:contain;">`
            : `<span style="font-size:14px;font-weight:700;color:#174ae6;">${escapeHtml(branding.name.slice(0, 2).toUpperCase() || PRODUCT_INITIALS)}</span>`;
    }
    function brandingHeader(branding, appName) {
        return `
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 28px;">
      <tr>
        <td align="center" width="40" height="40" style="width:40px;height:40px;vertical-align:middle;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 1px 2px rgba(15,23,42,0.06);">
          ${brandingLogo(branding)}
        </td>
        <td style="padding-left:10px;vertical-align:middle;font-size:18px;line-height:24px;font-weight:700;color:#0f172a;">${escapeHtml(appName)}</td>
      </tr>
    </table>
  `;
    }
    async function accountMailBranding(central) {
        const branding = await getAppBranding();
        return central ? { ...branding, name: DEFAULT_APP_BRANDING.name, logoDataUrl: DEFAULT_APP_BRANDING.logoDataUrl } : branding;
    }
    async function sendPasswordResetEmail(user, token, origin, central = false, expiryMinutes = central ? 30 : 60) {
        const link = resetUrl(token, origin);
        const escapedLink = escapeHtml(link);
        const name = escapeHtml(user.name);
        const branding = await accountMailBranding(central);
        const expiry = expiryMinutes === 60 ? "1 hour" : `${expiryMinutes} minutes`;
        const appName = central ? DEFAULT_APP_BRANDING.name : crmTitle(branding.name);
        const escapedAppName = escapeHtml(appName);
        await sendMail({
            typeId: 'password-reset',
            to: user.email,
            subject: `Reset your ${appName} password`,
            text: `Hi ${user.name},\n\nUse this link to reset your ${appName} password. This link expires in ${expiry}:\n${link}\n\nIf you did not request this, you can ignore this email.`,
            html: `
      <!doctype html>
      <html lang="en">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width,initial-scale=1">
          <title>Reset your ${escapedAppName} password</title>
        </head>
        <body style="margin:0;padding:0;background:#f4f5f7;color:#111827;font-family:Inter,'Segoe UI',Arial,sans-serif;-webkit-text-size-adjust:100%;">
          <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">Reset your ${escapedAppName} password securely. This link expires in ${expiry}.</div>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#f4f5f7;">
            <tr>
              <td align="center" style="padding:40px 16px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 1px 2px rgba(15,23,42,0.035),0 6px 18px rgba(15,23,42,0.04);">
                  <tr>
                    <td align="center" style="padding:36px 40px 34px;">
                      <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 30px;">
                        <tr>
                          <td align="center" width="40" height="40" style="width:40px;height:40px;vertical-align:middle;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 1px 2px rgba(15,23,42,0.06);">
                            ${brandingLogo(branding)}
                          </td>
                          <td style="padding-left:8px;vertical-align:middle;font-size:18px;line-height:24px;font-weight:700;letter-spacing:0;color:#0f172a;">${escapedAppName}</td>
                        </tr>
                      </table>

                      <p style="margin:0 0 8px;font-size:12px;line-height:18px;font-weight:700;letter-spacing:0.16em;color:#1e5eff;text-transform:uppercase;">Account recovery</p>
                      <h1 style="margin:0;font-size:28px;line-height:36px;font-weight:700;letter-spacing:-0.02em;color:#111827;">Reset your password</h1>
                      <p style="margin:12px 0 4px;font-size:15px;line-height:24px;color:#6b7280;">Hi ${name},</p>
                      <p style="margin:0 auto 26px;max-width:430px;font-size:15px;line-height:24px;color:#6b7280;">We received a request to reset the password for your ${escapedAppName} account.</p>

                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;">
                        <tr>
                          <td align="center" style="padding:0 0 24px;">
                            <a href="${escapedLink}" style="display:inline-block;min-width:190px;border-radius:10px;background:#1e5eff;color:#ffffff;padding:13px 22px;text-decoration:none;font-size:15px;line-height:22px;font-weight:700;">Reset password</a>
                          </td>
                        </tr>
                      </table>

                      <p style="margin:0 0 18px;font-size:14px;line-height:22px;color:#374151;">This secure link expires in <strong style="color:#111827;">${expiry}</strong>.</p>

                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;">
                        <tr>
                          <td align="left" style="border:1px solid #dce8ff;border-radius:12px;background:#eef4ff;padding:14px 16px;font-size:13px;line-height:21px;color:#143bb8;">
                            <strong>Didn&rsquo;t request this?</strong> You can safely ignore this email. Your password will remain unchanged.
                          </td>
                        </tr>
                      </table>

                      <div style="height:1px;background:#e5e7eb;margin:26px 0 20px;line-height:1px;">&nbsp;</div>
                      <p style="margin:0 0 6px;font-size:12px;line-height:18px;color:#9ca3af;">If the button does not work, copy and paste this link into your browser:</p>
                      <p style="margin:0;word-break:break-all;font-size:12px;line-height:18px;color:#6b7280;">${escapedLink}</p>
                    </td>
                  </tr>
                </table>
                <p style="margin:16px 0 0;font-size:12px;line-height:18px;color:#9ca3af;">${escapedAppName} &middot; Secure account access</p>
              </td>
            </tr>
          </table>
        </body>
      </html>
    `
        }, branding);
    }
    async function sendPasswordChangedEmail(user, changedAt = new Date(), origin, central = false) {
        const branding = await accountMailBranding(central);
        const appName = central ? DEFAULT_APP_BRANDING.name : crmTitle(branding.name), escapedAppName = escapeHtml(appName);
        const loginLink = `${origin || appUrl()}/`, recoveryLink = `${origin || appUrl()}/forgot-password`;
        const time = `${displayDateTimeValue(changedAt)} IST`;
        await sendMail({
            typeId: 'password-changed',
            to: user.email,
            subject: `Your ${appName} password was changed`,
            text: `Hi ${user.name},\n\nYour ${appName} password was changed successfully.\nTime: ${time}\n\nYou can now sign in using your updated password: ${loginLink}\n\nIf you did not make or authorize this change, reset your password immediately at ${recoveryLink} and contact your workspace administrator.`,
            html: `<!doctype html>
      <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Password changed</title></head>
      <body style="margin:0;padding:0;background:#f4f5f7;color:#111827;font-family:Inter,'Segoe UI',Arial,sans-serif;-webkit-text-size-adjust:100%;">
        <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">Your ${escapedAppName} password was changed successfully.</div>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#f4f5f7;"><tr><td align="center" style="padding:40px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 1px 2px rgba(15,23,42,0.035),0 6px 18px rgba(15,23,42,0.04);"><tr><td align="center" style="padding:36px 40px 34px;">
            <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 30px;"><tr>
              <td align="center" width="40" height="40" style="width:40px;height:40px;vertical-align:middle;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 1px 2px rgba(15,23,42,0.06);">${brandingLogo(branding)}</td>
              <td style="padding-left:8px;vertical-align:middle;font-size:18px;line-height:24px;font-weight:700;color:#0f172a;">${escapedAppName}</td>
            </tr></table>
            <p style="margin:0 0 8px;font-size:12px;line-height:18px;font-weight:700;letter-spacing:0.16em;color:#1e5eff;text-transform:uppercase;">Account security</p>
            <h1 style="margin:0;font-size:28px;line-height:36px;font-weight:700;letter-spacing:-0.02em;color:#111827;">Password changed</h1>
            <p style="margin:12px 0 4px;font-size:15px;line-height:24px;color:#6b7280;">Hi ${escapeHtml(user.name)},</p>
            <p style="margin:0 auto 26px;max-width:430px;font-size:15px;line-height:24px;color:#6b7280;">Your ${escapedAppName} password has been updated successfully. Use your updated password the next time you sign in.</p>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;"><tr><td align="center" style="border:1px solid #dce8ff;border-radius:12px;background:#eef4ff;padding:18px 16px;font-size:14px;line-height:22px;color:#143bb8;"><strong>Password updated</strong><br>${escapeHtml(time)}</td></tr></table>
            <p style="margin:24px 0 18px;font-size:14px;line-height:22px;color:#374151;">If you made or authorized this change, no further action is needed.</p>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:0 0 24px;"><a href="${escapeHtml(loginLink)}" style="display:inline-block;min-width:190px;border-radius:10px;background:#1e5eff;color:#ffffff;padding:13px 22px;text-decoration:none;font-size:15px;line-height:22px;font-weight:700;">Sign in to workspace</a></td></tr></table>
            <div style="height:1px;background:#e5e7eb;margin:0 0 20px;line-height:1px;">&nbsp;</div>
            <p style="margin:0;font-size:13px;line-height:21px;color:#6b7280;"><strong>Didn&rsquo;t authorize this change?</strong> <a href="${escapeHtml(recoveryLink)}" style="color:#1e5eff;">Reset your password immediately</a> and contact your workspace administrator.</p>
          </td></tr></table>
          <p style="margin:16px 0 0;font-size:12px;line-height:18px;color:#9ca3af;">${escapedAppName} &middot; Secure account access</p>
        </td></tr></table>
      </body></html>`
        }, branding);
    }
    async function sendLoginOtpEmail(user, otp, central = false) {
        const name = escapeHtml(user.name);
        const code = escapeHtml(otp);
        const branding = await accountMailBranding(central);
        if (!branding.senderEmail) {
            const error = Object.assign(new Error("Login codes are disabled until a sender email is saved in branding."), { code: 'MAIL_SENDER_NOT_CONFIGURED' });
            await reportEmailAttempt('login-otp', 'failed', error);
            throw error;
        }
        const appName = central ? DEFAULT_APP_BRANDING.name : crmTitle(branding.name);
        const escapedAppName = escapeHtml(appName);
        const logo = brandingLogo(branding);
        await sendMail({
            typeId: 'login-otp',
            to: user.email,
            subject: `Your ${appName} login code`,
            text: `Hi ${user.name},\n\nYour ${appName} login code is ${otp}. This code expires in 10 minutes.\n\nIf you did not try to sign in, please ignore this email.`,
            html: `
      <!doctype html>
      <html lang="en">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width,initial-scale=1">
          <title>Your ${escapedAppName} login code</title>
        </head>
        <body style="margin:0;padding:0;background:#f4f5f7;color:#111827;font-family:Inter,'Segoe UI',Arial,sans-serif;-webkit-text-size-adjust:100%;">
          <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">Use this secure code to sign in to ${escapedAppName}.</div>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#f4f5f7;">
            <tr>
              <td align="center" style="padding:40px 16px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 1px 2px rgba(15,23,42,0.035),0 6px 18px rgba(15,23,42,0.04);">
                  <tr>
                    <td align="center" style="padding:36px 40px 34px;">
                      <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 30px;">
                        <tr>
                          <td align="center" width="40" height="40" style="width:40px;height:40px;vertical-align:middle;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 1px 2px rgba(15,23,42,0.06);">
                            ${logo}
                          </td>
                          <td style="padding-left:8px;vertical-align:middle;font-size:18px;line-height:24px;font-weight:700;letter-spacing:0;color:#0f172a;">${escapedAppName}</td>
                        </tr>
                      </table>

                      <p style="margin:0 0 8px;font-size:12px;line-height:18px;font-weight:700;letter-spacing:0.16em;color:#1e5eff;text-transform:uppercase;">Secure sign in</p>
                      <h1 style="margin:0;font-size:28px;line-height:36px;font-weight:700;letter-spacing:-0.02em;color:#111827;">Your login code</h1>
                      <p style="margin:12px 0 4px;font-size:15px;line-height:24px;color:#6b7280;">Hi ${name},</p>
                      <p style="margin:0 0 26px;font-size:15px;line-height:24px;color:#6b7280;">Use this code to complete your sign in to ${escapedAppName}.</p>

                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;">
                        <tr>
                          <td align="center" style="border:1px solid #dce8ff;border-radius:12px;background:#eef4ff;padding:22px 16px;">
                            <div style="font-size:34px;line-height:42px;font-weight:700;letter-spacing:9px;color:#1e5eff;">${code}</div>
                          </td>
                        </tr>
                      </table>

                      <p style="margin:24px 0 18px;font-size:14px;line-height:22px;color:#374151;">This code expires in <strong style="color:#111827;">10 minutes</strong>.</p>

                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;">
                        <tr>
                          <td align="left" style="border:1px solid #dce8ff;border-radius:12px;background:#eef4ff;padding:14px 16px;font-size:13px;line-height:21px;color:#143bb8;">
                            <strong>Keep your account secure.</strong> Never share this code. Our team will not ask for it by phone, message, or email.
                          </td>
                        </tr>
                      </table>

                      <div style="height:1px;background:#e5e7eb;margin:26px 0 20px;line-height:1px;">&nbsp;</div>
                      <p style="margin:0;font-size:13px;line-height:21px;color:#6b7280;">If you did not try to sign in, you can safely ignore this email.</p>
                    </td>
                  </tr>
                </table>
                <p style="margin:16px 0 0;font-size:12px;line-height:18px;color:#9ca3af;">${escapedAppName} &middot; Secure account access</p>
              </td>
            </tr>
          </table>
        </body>
      </html>
    `
        }, branding);
    }
    async function sendWorkspaceInvitationEmail(user, link, centralOrigin) {
      const name = escapeHtml(user.name);
      const branding = await accountMailBranding(false);
      const appName = crmTitle(branding.name);
      const instructions = centralOrigin
        ? "You have been invited to a workspace. Sign in with your existing Stvoo account and verify your email to accept it. If you do not have a password yet, request a password reset using the link below. Your Stvoo password is shared across your linked online workspaces."
        : `Your ${appName} account has been created. Set your password using the link below. This link expires in 1 hour.`;
      await sendMail({
        typeId: 'workspace-invitation',
        to: user.email,
        subject: centralOrigin ? `Your ${appName} workspace invitation` : `Set your ${appName} password`,
        text: `Hi ${user.name},\n\n${instructions}\n${link}`,
        html: `
          <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a">
            ${brandingHeader(branding, appName)}
            <h2 style="margin:0 0 12px">Welcome to ${escapeHtml(appName)}</h2>
            <p>Hi ${name},</p>
            <p>${escapeHtml(instructions)}</p>
            <p><a href="${link}" style="display:inline-block;border-radius:10px;background:#1e5eff;color:#fff;padding:12px 18px;text-decoration:none;font-weight:700">${centralOrigin ? "Set up account access" : "Set password"}</a></p>
            <p style="color:#64748b;font-size:13px">If the button does not work, open this link:<br>${link}</p>
          </div>
        `
      }, branding);
    }

    async function sendLoginAlertEmail(user, signIn, profilePath = "/profile") {
      const branding = await accountMailBranding(false);
      // Admin resolves the sender from workspace branding and its SMTP defaults.
      // Missing branding must not silently suppress a successful sign-in alert.
      const appName = crmTitle(branding.name);
      const escapedAppName = escapeHtml(appName);
      const name = escapeHtml(user.name);
      const device = escapeHtml(signIn.deviceLabel);
      const ipAddress = signIn.ipAddress ? escapeHtml(signIn.ipAddress) : "Not available";
      const signedInAt = `${displayDateTimeValue(signIn.signedInAt)} IST`;
      const profileLink = appUrl()+profilePath;
      const escapedProfileLink = escapeHtml(profileLink);

      await sendMail({
        typeId: 'login-alert',
        to: user.email,
        subject: `New sign-in to your ${appName} account`,
        text: `Hi ${user.name},\n\nA new sign-in to your ${appName} account was recorded.\n\nTime: ${signedInAt}\nDevice: ${signIn.deviceLabel}\nIP address: ${signIn.ipAddress ?? "Not available"}\n\nIf this was you, no action is needed. If you do not recognize this sign-in, review your active sessions and change your password: ${profileLink}`,
        html: `
          <!doctype html>
          <html lang="en">
            <head>
              <meta charset="utf-8">
              <meta name="viewport" content="width=device-width,initial-scale=1">
              <title>New sign-in to your ${escapedAppName} account</title>
            </head>
            <body style="margin:0;padding:0;background:#f4f5f7;color:#111827;font-family:Inter,'Segoe UI',Arial,sans-serif;-webkit-text-size-adjust:100%;">
              <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">A new sign-in to your ${escapedAppName} account was recorded.</div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#f4f5f7;">
                <tr>
                  <td align="center" style="padding:40px 16px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 1px 2px rgba(15,23,42,0.035),0 6px 18px rgba(15,23,42,0.04);">
                      <tr>
                        <td align="center" style="padding:36px 40px 34px;">
                          <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 30px;">
                            <tr>
                              <td align="center" width="40" height="40" style="width:40px;height:40px;vertical-align:middle;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 1px 2px rgba(15,23,42,0.06);">
                                ${brandingLogo(branding)}
                              </td>
                              <td style="padding-left:8px;vertical-align:middle;font-size:18px;line-height:24px;font-weight:700;color:#0f172a;">${escapedAppName}</td>
                            </tr>
                          </table>

                          <p style="margin:0 0 8px;font-size:12px;line-height:18px;font-weight:700;letter-spacing:0.16em;color:#1e5eff;text-transform:uppercase;">Account activity</p>
                          <h1 style="margin:0;font-size:28px;line-height:36px;font-weight:700;letter-spacing:-0.02em;color:#111827;">New sign-in detected</h1>
                          <p style="margin:12px 0 4px;font-size:15px;line-height:24px;color:#6b7280;">Hi ${name},</p>
                          <p style="margin:0 auto 26px;max-width:430px;font-size:15px;line-height:24px;color:#6b7280;">Your ${escapedAppName} account was just signed in. Here are the details:</p>

                          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border:1px solid #dce8ff;border-radius:12px;background:#eef4ff;text-align:left;">
                            <tr><td style="padding:17px 18px 10px;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#5370ab;">Time</td><td style="padding:17px 18px 10px;font-size:14px;font-weight:600;color:#143bb8;">${escapeHtml(signedInAt)}</td></tr>
                            <tr><td style="padding:10px 18px;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#5370ab;">Device</td><td style="padding:10px 18px;font-size:14px;font-weight:600;color:#143bb8;">${device}</td></tr>
                            <tr><td style="padding:10px 18px 17px;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#5370ab;">IP address</td><td style="padding:10px 18px 17px;font-size:14px;font-weight:600;color:#143bb8;">${ipAddress}</td></tr>
                          </table>

                          <p style="margin:24px 0 18px;font-size:14px;line-height:22px;color:#374151;">If this was you, no action is needed.</p>
                          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;">
                            <tr><td align="center" style="padding:0 0 22px;"><a href="${escapedProfileLink}" style="display:inline-block;min-width:190px;border-radius:10px;background:#1e5eff;color:#ffffff;padding:13px 22px;text-decoration:none;font-size:15px;line-height:22px;font-weight:700;">Review active sessions</a></td></tr>
                          </table>

                          <div style="height:1px;background:#e5e7eb;margin:0 0 20px;line-height:1px;">&nbsp;</div>
                          <p style="margin:0;font-size:13px;line-height:21px;color:#6b7280;">Don&rsquo;t recognize this sign-in? Review your active sessions and change your password immediately.</p>
                        </td>
                      </tr>
                    </table>
                    <p style="margin:16px 0 0;font-size:12px;line-height:18px;color:#9ca3af;">${escapedAppName} &middot; Secure account access</p>
                  </td>
                </tr>
              </table>
            </body>
          </html>
        `
      }, branding);
    }
    return {sendWorkspaceInvitationEmail,sendLoginAlertEmail, sendPasswordResetEmail, sendPasswordChangedEmail, sendLoginOtpEmail };
}
