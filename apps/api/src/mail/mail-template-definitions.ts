export type MailTemplateKey =
  | 'two-factor-code'
  | 'password-reset'
  | 'investor-invitation'
  | 'investor-onboarding-documents'
  | 'kyc-requested'
  | 'kyc-final-approval-admin'
  | 'onboarding-step-investor'
  | 'onboarding-step-solicitor'
  | 'engagement-signing-request-solicitor'
  | 'subscription-signing-request'
  | 'subscription-review-solicitor'
  | 'investor-reminder'
  | 'report-uploaded-notification'
  | 'staff-invitation'
  | 'kyc-document-uploaded'
  | 'subscription-resignature-investor'
  | 'kyc-resend-request'
  | 'kyc-submission-completed-admin'
  | 'funds-transfer-admin'
  | 'subscription-countersign-request-admin'
  | 'subscription-signature-reminder';

export type MailTemplateDefinition = {
  key: MailTemplateKey;
  label: string;
  description: string;
  fromName: string;
  subject: string;
  htmlBody: string;
  sampleVariables: Record<string, string>;
};

export const MAIL_TEMPLATE_DEFINITIONS: MailTemplateDefinition[] = [
  {
    key: 'two-factor-code',
    label: 'Two-Factor Code',
    description: 'Sent during login when a one-time access code is required.',
    fromName: 'Aurus Security',
    subject: 'Your Aurus Access Code',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #0f172a; text-align: center;">Aurus Secure Access</h2>
        <p style="text-align: center; color: #64748b;">Enter the following code to complete your login.</p>
        <div style="background: #f8fafc; padding: 30px; border-radius: 15px; text-align: center; margin: 20px 0;">
          <span style="font-size: 32px; font-weight: 800; letter-spacing: 5px; color: #0f172a;">{{code}}</span>
        </div>
        <p style="text-align: center; font-size: 12px; color: #94a3b8;">This code will expire in 10 minutes. If you did not request this code, please secure your account immediately.</p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus.</p>
      </div>
    `,
    sampleVariables: {
      code: '123456',
      year: '2026',
    },
  },
  {
    key: 'password-reset',
    label: 'Password Reset',
    description:
      'Sent when a user requests a password reset from the login screen.',
    fromName: 'Aurus Security',
    subject: 'Reset your Aurus password',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #0f172a; text-align: center;">Password Reset Request</h2>
        <p style="color: #64748b;">Dear {{fullName}},</p>
        <p style="color: #64748b;">We received a request to reset the password for your Aurus account.</p>
        <p style="color: #64748b;">Use the secure link below to choose a new password. This link expires in 30 minutes.</p>
        <p style="text-align: center; margin: 30px 0;">
          <a href="{{resetUrl}}" style="background: #0f172a; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; display: inline-block;">Reset Password</a>
        </p>
        <p style="color: #64748b; font-size: 13px;">If you did not request this change, you can ignore this email and your password will remain unchanged.</p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus.</p>
      </div>
    `,
    sampleVariables: {
      fullName: 'Investor Name',
      resetUrl: 'http://localhost:5173/reset-password?token=example-token',
      year: '2026',
    },
  },
  {
    key: 'investor-invitation',
    label: 'Investor Invitation',
    description: 'Sent when a new investor account is created.',
    fromName: 'Aurus Impact Capital',
    subject: 'Your Aurus portal access',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #0f172a; text-align: center;">Your Aurus portal access</h2>
        <p style="color: #64748b;">Dear {{fullName}},</p>
        <p style="color: #64748b;">An Aurus portal account has been created for you. Use the secure link below to set your password and sign in.</p>
        <div style="background: #f8fafc; padding: 20px; border-radius: 10px; margin: 20px 0;">
          <p style="margin: 5px 0;"><strong>Email:</strong> {{email}}</p>
        </div>
        <p style="text-align: center; margin-top: 30px;">
          <a href="{{setupUrl}}" style="background: #0f172a; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; display: inline-block;">Set password</a>
        </p>
        <p style="color: #64748b; font-size: 13px;">This setup link expires in 14 days and can be used once. If you were not expecting this email, please contact Aurus before taking any action.</p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus.</p>
      </div>
    `,
    sampleVariables: {
      fullName: 'Investor Name',
      email: 'investor@example.com',
      setupUrl: 'http://localhost:5173/auth/setup-password?token=example-token',
      year: '2026',
    },
  },
  {
    key: 'investor-onboarding-documents',
    label: 'Investor Onboarding Documents',
    description:
      'Sent once after an investor completes first-login portal setup, with onboarding documents attached.',
    fromName: 'Aurus Impact Capital',
    subject: 'Welcome to Aurus Impact Capital',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #0f172a; text-align: center;">Welcome to Aurus Impact Capital</h2>
        <p style="color: #64748b;">Dear {{fullName}},</p>
        <p style="color: #64748b;">Welcome to Aurus Impact Capital.</p>
        <p style="color: #64748b;">Thank you for registering on the Aurus Investor Portal.</p>
        <p style="color: #64748b;">As the next step in your onboarding process, please log in to your account to review and sign the Solicitor's Engagement Letter and arrange payment of the applicable solicitor's fees in accordance with the engagement documentation.</p>
        <p style="color: #64748b;">Once the engagement letter has been signed and the solicitor's fees have been received, our appointed solicitor will contact you directly to guide you through the next steps of the onboarding process.</p>
        <p style="color: #64748b;">Please find attached the following documents for your information and records. These documents contain important information about Aurus Impact Capital, the investment opportunity, the applicable terms, and the procedures relevant to your investment. We recommend that you read them carefully.</p>
        <ul style="color: #64748b; padding-left: 20px; margin: 0 0 16px 0;">
          <li style="margin-bottom: 6px;">Aurus Impact Capital – FAQs</li>
          <li style="margin-bottom: 6px;">Aurus Impact Capital – Subscription Letter</li>
          <li style="margin-bottom: 6px;">Aurus Impact Capital – Offering Document</li>
          <li>FATCA and CRS Declaration</li>
        </ul>
        <p style="color: #64748b;">If you have any questions or require clarification regarding the documentation or the onboarding process, please email <a href="mailto:xxx@aurusic.com" style="color: #2563eb;">xxx@aurusic.com</a> and a member of our team will be pleased to assist you.</p>
        <p style="color: #64748b; margin-top: 24px;">Kind regards,</p>
        <p style="color: #0f172a; font-weight: bold;">Aurus Impact Capital</p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus Impact Capital.</p>
      </div>
    `,
    sampleVariables: {
      fullName: 'Paras Sutaria',
      year: '2026',
    },
  },
  {
    key: 'staff-invitation',
    label: 'Account Invitation',
    description:
      'Sent when a new platform account is created.',
    fromName: 'Aurus Impact Capital',
    subject: 'Your Aurus portal access',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #0f172a; text-align: center;">Your Aurus portal access</h2>
        <p style="color: #64748b;">Dear {{fullName}},</p>
        <p style="color: #64748b;">The account has been created for you. Please use the secure link below to set your password and log in:</p>
        <div style="background: #f8fafc; padding: 20px; border-radius: 10px; margin: 20px 0;">
          <p style="margin: 5px 0;"><strong>Email:</strong> {{email}}</p>
          <p style="margin: 5px 0;"><strong>Role:</strong> {{role}}</p>
        </div>
        <p style="text-align: center; margin-top: 30px;">
          <a href="{{setupUrl}}" style="background: #0f172a; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; display: inline-block;">Set password</a>
        </p>
        <p style="color: #64748b; font-size: 13px;">This setup link expires in 14 days and can be used once. If you were not expecting this email, please contact Aurus before taking any action.</p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus.</p>
      </div>
    `,
    sampleVariables: {
      fullName: 'Account Holder',
      email: 'user@aurus.com',
      role: 'Solicitor',
      setupUrl: 'http://localhost:5173/auth/setup-password?token=example-token',
      year: '2026',
    },
  },
  {
    key: 'kyc-requested',
    label: 'Due Diligence Tracking Started',
    description:
      'Notifies the investor that the external Due Diligence tracking process has started.',
    fromName: 'Aurus Compliance',
    subject: 'Due Diligence Verification Tracking - Aurus',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #0f172a; text-align: center;">External Due Diligence Process Started</h2>
        <p style="color: #64748b;">Dear {{fullName}},</p>
        <p style="color: #64748b;">Your engagement payment has been confirmed. The external Due Diligence tracking process has now begun.</p>
        <p style="color: #64748b;">Our compliance partner should reach out to you shortly if they haven't already. Your assigned solicitor will upload reports and update the system as the checks progress.</p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus.</p>
      </div>
    `,
    sampleVariables: {
      fullName: 'Investor Name',
      year: '2026',
    },
  },
  {
    key: 'kyc-final-approval-admin',
    label: 'KYC Final Approval Required (Admin)',
    description:
      'Notifies administrators when solicitor review is complete and a final admin approval is required.',
    fromName: 'Aurus Compliance',
    subject: 'Action Required: Final KYC approval needed for {{investorName}}',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <div style="background: #0f172a; padding: 24px 20px; border-radius: 10px 10px 0 0; text-align: center; margin: -20px -20px 20px;">
          <h2 style="color: white; margin: 0; font-size: 20px;">Final KYC Approval Required</h2>
        </div>
        <p style="color: #64748b;">Dear Admin,</p>
        <p style="color: #64748b;">
          The due diligence report and solicitor approval are now complete for <strong>{{investorName}}</strong>.
          This investor is waiting for administrator review and final approval before moving to the subscription phase.
        </p>
        <div style="background: #eff6ff; border: 1px solid #bfdbfe; padding: 16px 20px; border-radius: 8px; margin: 20px 0;">
          <p style="margin: 0 0 8px; font-weight: bold; color: #1d4ed8;">Investor Details</p>
          <p style="margin: 4px 0; color: #1d4ed8;"><strong>Name:</strong> {{investorName}}</p>
          <p style="margin: 4px 0; color: #1d4ed8;"><strong>Email:</strong> {{investorEmail}}</p>
          <p style="margin: 4px 0; color: #1d4ed8;"><strong>Status:</strong> Final Approval Required</p>
        </div>
        <p style="text-align: center; margin-top: 30px;">
          <a href="{{appUrl}}/app/investors/{{investorId}}" style="background: #0f172a; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: bold;">Review Investor â†’</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus.</p>
      </div>
    `,
    sampleVariables: {
      investorName: 'John Investor',
      investorEmail: 'investor@example.com',
      investorId: 'abc-123',
      appUrl: 'http://localhost:5173',
      year: '2026',
    },
  },
  {
    key: 'onboarding-step-investor',
    label: 'Onboarding Update (Investor)',
    description: 'Informs investor when onboarding stage changes.',
    fromName: 'Aurus Onboarding',
    subject: 'Onboarding update: {{toLabel}}',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
        <div style="background: #0f172a; border-radius: 10px; padding: 28px 24px; text-align: center; margin-bottom: 24px;">
          <h2 style="color: #ffffff; margin: 0 0 6px 0; font-size: 22px;">Your Onboarding Has Advanced</h2>
          <span style="display: inline-block; background: rgba(255,255,255,0.15); color: #93c5fd; font-size: 12px; font-weight: 600; padding: 4px 12px; border-radius: 20px; letter-spacing: 0.05em;">{{phaseLabel}}</span>
        </div>
        <p style="color: #475569; margin: 0 0 12px;">Dear <strong>{{investorName}}</strong>,</p>
        <p style="color: #475569; margin: 0 0 20px;">Your investment journey has moved to a new stage:</p>
        <div style="background: #f0fdf4; border: 1px solid #86efac; border-radius: 10px; padding: 18px 20px; margin-bottom: 20px;">
          <p style="margin: 0 0 8px; font-size: 12px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 700;">Previous stage</p>
          <p style="margin: 0 0 16px; color: #374151; font-size: 15px;">{{fromLabel}}</p>
          <p style="margin: 0 0 8px; font-size: 12px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 700;">Current stage</p>
          <p style="margin: 0; color: #0f172a; font-size: 17px; font-weight: 700;">{{toLabel}}</p>
        </div>
        {{nextStepHint}}
        <p style="text-align: center; margin: 28px 0 20px;">
          <a href="{{appUrl}}/app/onboarding" style="background: #0f172a; color: white; padding: 13px 30px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: 600;">Open Onboarding Portal</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="text-align: center; font-size: 11px; color: #94a3b8;">Questions? Reach out via the secure messaging system in your dashboard.</p>
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus. Investor Portal.</p>
      </div>
    `,
    sampleVariables: {
      investorName: 'Investor Name',
      fromLabel: 'Phase 1 Complete — Engagement Signed',
      toLabel: 'Phase 2 Begins — Awaiting Retainer Payment',
      phaseLabel: 'Phase 2: Compliance',
      nextStepHint:
        '<div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 14px 18px; margin-bottom: 20px;"><p style="margin: 0; color: #1e40af; font-size: 14px;">💡 <strong>Next step:</strong> Please transfer your solicitor retainer. Your solicitor will provide the bank details.</p></div>',
      appUrl: 'http://localhost:5173',
      year: '2026',
    },
  },
  {
    key: 'onboarding-step-solicitor',
    label: 'Onboarding Update (Solicitor)',
    description: 'Informs assigned solicitor when investor stage changes.',
    fromName: 'Aurus Onboarding',
    subject: '{{phaseLabel}}: {{investorName}} — {{toLabel}}',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
        <div style="background: #0f172a; border-radius: 10px; padding: 28px 24px; text-align: center; margin-bottom: 24px;">
          <h2 style="color: #ffffff; margin: 0 0 6px 0; font-size: 22px;">Investor Status Update</h2>
          <span style="display: inline-block; background: rgba(255,255,255,0.15); color: #93c5fd; font-size: 12px; font-weight: 600; padding: 4px 12px; border-radius: 20px; letter-spacing: 0.05em;">{{phaseLabel}}</span>
        </div>
        <p style="color: #475569; margin: 0 0 20px;">Investor <strong>{{investorName}}</strong> (<a href="mailto:{{investorEmail}}" style="color: #3b82f6;">{{investorEmail}}</a>) has advanced to a new onboarding stage.</p>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px 20px; margin-bottom: 20px;">
          <p style="margin: 0 0 8px; font-size: 12px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 700;">Previous stage</p>
          <p style="margin: 0 0 16px; color: #374151; font-size: 15px;">{{fromLabel}}</p>
          <p style="margin: 0 0 8px; font-size: 12px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 700;">Current stage</p>
          <p style="margin: 0; color: #0f172a; font-size: 17px; font-weight: 700;">{{toLabel}}</p>
        </div>
        {{nextStepHint}}
        <p style="text-align: center; margin: 28px 0 20px;">
          <a href="{{appUrl}}/app/investors" style="background: #0f172a; color: white; padding: 13px 30px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: 600;">Open Investor Portal</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus. Staff Portal.</p>
      </div>
    `,
    sampleVariables: {
      investorName: 'Investor Name',
      investorEmail: 'investor@example.com',
      fromLabel: 'Phase 2 Begins — Awaiting Retainer Payment',
      toLabel: 'KYC Documents Under Review',
      phaseLabel: 'Phase 2: Compliance',
      nextStepHint:
        '<div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 14px 18px; margin-bottom: 20px;"><p style="margin: 0; color: #1e40af; font-size: 14px;">💡 <strong>Action required:</strong> Please review the uploaded KYC documents and approve or request corrections.</p></div>',
      appUrl: 'http://localhost:5173',
      year: '2026',
    },
  },
  {
    key: 'engagement-signing-request-solicitor',
    label: 'Engagement Signed Notification',
    description:
      'Sent to the assigned solicitor after the investor signs the engagement letter.',
    fromName: 'Aurus Onboarding',
    subject: 'Engagement letter signed: {{investorName}}',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
        <div style="background: #0f172a; border-radius: 10px; padding: 28px 24px; text-align: center; margin-bottom: 24px;">
          <h2 style="color: #ffffff; margin: 0 0 6px 0; font-size: 22px;">Engagement Letter Signed</h2>
          <span style="display: inline-block; background: rgba(255,255,255,0.15); color: #93c5fd; font-size: 12px; font-weight: 600; padding: 4px 12px; border-radius: 20px; letter-spacing: 0.05em;">Phase 1: Engagement</span>
        </div>
        <p style="color: #475569; margin: 0 0 12px;">Dear {{solicitorName}},</p>
        <p style="color: #475569; margin: 0 0 18px;">The engagement letter for <strong>{{investorName}}</strong> has now been signed by the investor.</p>
        {{signatoryLine}}
        <p style="color: #475569; margin: 0 0 20px;">Please review the investor record in the staff portal and proceed with the next engagement and onboarding steps.</p>
        <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 10px; padding: 16px 18px; margin-bottom: 22px;">
          <p style="margin: 0; color: #1e40af; font-size: 14px;"><strong>Next step:</strong> Open the staff portal to continue the investor onboarding workflow.</p>
        </div>
        <p style="text-align: center; margin: 28px 0 20px;">
          <a href="{{appUrl}}/app/investors" style="background: #0f172a; color: white; padding: 13px 30px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: 600;">Open Staff Portal</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus. Staff Portal.</p>
      </div>
    `,
    sampleVariables: {
      solicitorName: 'Solicitor Name',
      investorName: 'Investor Name',
      signatoryLine: '<p style="color: #475569; margin: 0 0 18px;"><strong>Signatory:</strong> Jane Director</p>',
      appUrl: 'http://localhost:5173',
      year: '2026',
    },
  },
  {
    key: 'subscription-signing-request',
    label: 'Subscription Signing Request',
    description: 'Sent when subscription documents are ready for signature.',
    fromName: 'Aurus Investor Portal',
    subject: 'Subscription Documents Ready for Signature',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #0f172a; text-align: center;">Subscription Signature Required</h2>
        <p style="color: #64748b;">Dear {{fullName}},</p>
        <p style="color: #64748b;">Your subscription documents are now available for signature.</p>
        <p style="color: #64748b;"><strong>Please check your inbox for an official email from Zoho Sign</strong> to review and sign the documents securey.</p>
        <p style="color: #64748b; font-size: 12px; margin-top: 20px;">Once you have signed, the documents will be automatically returned to us for final processing.</p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus.</p>
      </div>
    `,
    sampleVariables: {
      fullName: 'Investor Name',
      year: '2026',
    },
  },
  {
    key: 'subscription-review-solicitor',
    label: 'Subscription Review Assigned',
    description:
      'Sent to the assigned solicitor when a subscription pack is signed and needs confirmation.',
    fromName: 'Aurus Investor Portal',
    subject: 'Action Required: Review Signed Subscription for {{investorName}}',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #0f172a; text-align: center;">Subscription Review Required</h2>
        <p style="color: #64748b;">Dear {{solicitorName}},</p>
        <p style="color: #64748b;">Investor <strong>{{investorName}}</strong> has successfully completed their subscription document signatures.</p>
        <p style="color: #64748b;">You have been assigned to review these signed documents and confirm the subscription in the administrative portal.</p>
        <p style="text-align: center; margin-top: 24px;">
          <a href="{{appUrl}}/app/investors" style="background: #0f172a; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; display: inline-block;">Review in Portal</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus.</p>
      </div>
    `,
    sampleVariables: {
      investorName: 'Investor Name',
      appUrl: 'http://localhost:5173',
      year: '2026',
    },
  },
  {
    key: 'subscription-resignature-investor',
    label: 'Subscription Resignature Required',
    description:
      'Urgent notification to investor when documents are rejected by solicitor.',
    fromName: 'Aurus Investor Portal',
    subject: 'URGENT: Resignature required for your subscription documents',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #ef4444; text-align: center;">Resignature Required</h2>
        <p style="color: #334155;">Hello {{investorName}},</p>
        <p style="color: #334155;">Your recently signed subscription documents have been reviewed by our compliance team and <strong>action is required</strong>.</p>
        
        <div style="background: #fff1f2; border: 1px solid #fecaca; border-radius: 8px; padding: 16px; margin: 20px 0;">
          <p style="margin: 0 0 8px 0; font-weight: bold; color: #991b1b;">Reason for resubmission:</p>
          <p style="margin: 0; color: #b91c1c; font-style: italic;">"{{remarks}}"</p>
        </div>

        <p style="color: #334155;">Please log into the portal to review the feedback and complete the signature process again.</p>
        
        <p style="text-align: center; margin-top: 24px;">
          <a href="{{appUrl}}/app/onboarding" style="background: #0f172a; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: bold;">Review and Sign Again</a>
        </p>
        
        <p style="color: #64748b; font-size: 13px; margin-top: 24px;">If you have any questions, please reach out via the secure messaging system in your dashboard.</p>
        
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus.</p>
      </div>
    `,
    sampleVariables: {
      investorName: 'Investor Name',
      remarks:
        'The signature on page 4 is illegible. Please sign again clearly.',
      appUrl: 'http://localhost:5173',
      year: '2026',
    },
  },
  {
    key: 'investor-reminder',
    label: 'Investor Reminder',
    description: 'Manual reminder email sent from the investor directory.',
    fromName: 'Aurus Onboarding',
    subject: 'Reminder: action required on your investor onboarding',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #0f172a; text-align: center;">Action required</h2>
        <p style="color: #64748b;">Dear {{fullName}},</p>
        <p style="color: #64748b;">This is a reminder that your onboarding is currently at <strong>{{statusLabel}}</strong>.</p>
        <p style="color: #64748b;">Please sign in to continue the required steps.</p>
        <p style="text-align: center; margin-top: 24px;">
          <a href="{{appUrl}}/app/onboarding" style="background: #0f172a; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; display: inline-block;">Open Onboarding</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus.</p>
      </div>
    `,
    sampleVariables: {
      fullName: 'Investor Name',
      statusLabel: 'KYC Submitted',
      appUrl: 'http://localhost:5173',
      year: '2026',
    },
  },
  {
    key: 'report-uploaded-notification',
    label: 'Report Uploaded Notification',
    description:
      'Notifies an investor when a new report is uploaded to their vault.',
    fromName: 'Aurus Reports',
    subject: 'New Report Available: {{reportName}}',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #0f172a; text-align: center;">New Report Uploaded</h2>
        <p style="color: #64748b;">Dear {{investorName}},</p>
        <p style="color: #64748b;">A new report has been uploaded to your document vault.</p>
        <div style="background: #f8fafc; padding: 20px; border-radius: 10px; margin: 20px 0;">
          <p style="margin: 5px 0;"><strong>Report Name:</strong> {{reportName}}</p>
          <p style="margin: 5px 0;"><strong>Category:</strong> {{category}}</p>
        </div>
        <p style="color: #64748b;">You can view and download this report by logging into your portal.</p>
        <p style="text-align: center; margin-top: 30px;">
          <a href="{{appUrl}}/app/vault" style="background: #0f172a; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; display: inline-block;">Open Document Vault</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus.</p>
      </div>
    `,
    sampleVariables: {
      investorName: 'Investor Name',
      reportName: 'Q1 2026 Investment Report',
      category: 'Quarterly Report',
      appUrl: 'http://localhost:5173',
      year: '2026',
    },
  },
  {
    key: 'kyc-document-uploaded',
    label: 'KYC Document Uploaded',
    description:
      'Notifies the assigned solicitor when an investor uploads a KYC document.',
    fromName: 'Aurus System',
    subject: 'New KYC Document Uploaded: {{investorName}}',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #0f172a; text-align: center;">New KYC Document</h2>
        <p style="color: #64748b;">Dear {{solicitorName}},</p>
        <p style="color: #64748b;">Investor <strong>{{investorName}}</strong> has uploaded a new document to their KYC folder.</p>
        <div style="background: #f8fafc; padding: 20px; border-radius: 10px; margin: 20px 0;">
          <p style="margin: 5px 0;"><strong>Document Name:</strong> {{fileName}}</p>
          <p style="margin: 5px 0;"><strong>Investor Email:</strong> {{investorEmail}}</p>
        </div>
        <p style="text-align: center; margin-top: 30px;">
          <a href="{{appUrl}}/app/investors" style="background: #0f172a; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; display: inline-block;">Review in Portal</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus.</p>
      </div>
    `,
    sampleVariables: {
      solicitorName: 'Solicitor Name',
      investorName: 'Investor Name',
      investorEmail: 'investor@example.com',
      fileName: 'passport.pdf',
      appUrl: 'http://localhost:5173',
      year: '2026',
    },
  },
  {
    key: 'kyc-resend-request',
    label: 'KYC Resend Request',
    description:
      'Notifies the investor that they need to re-upload KYC documents with specific remarks.',
    fromName: 'Aurus Compliance',
    subject: 'Action Required: Update your KYC Documents',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #0f172a; text-align: center;">KYC Update Required</h2>
        <p style="color: #64748b;">Dear {{investorName}},</p>
        <p style="color: #64748b;">Our compliance team has reviewed your KYC documents and requires a re-upload of some items to proceed with your onboarding.</p>
        <div style="background: #fef2f2; border: 1px solid #fecaca; padding: 20px; border-radius: 10px; margin: 20px 0;">
          <p style="margin: 0; color: #991b1b; font-weight: 700; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em;">Solicitor Remarks:</p>
          <p style="margin: 10px 0 0 0; color: #7f1d1d; line-height: 1.5;">{{remarks}}</p>
        </div>
        <p style="color: #64748b;">Please log in to your portal to upload the corrected documents.</p>
        <p style="text-align: center; margin-top: 30px;">
          <a href="{{appUrl}}/app/onboarding" style="background: #0f172a; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; display: inline-block;">Update KYC inside Portal</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus.</p>
      </div>
    `,
    sampleVariables: {
      investorName: 'Investor Name',
      remarks:
        'Your Proof of Address document is older than 3 months. Please provide a more recent utility bill.',
      appUrl: 'http://localhost:5173',
      year: '2026',
    },
  },
  {
    key: 'kyc-submission-completed-admin',
    label: 'Due Diligence Approved — Admin Action Required',
    description:
      'Notifies administrators when the external Due Diligence process is fully approved and the subscription letter needs to be uploaded.',
    fromName: 'Aurus Compliance',
    subject:
      'Action Required: Due Diligence Approved for {{investorName}} — Upload Subscription Letter',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <div style="background: #0f172a; padding: 24px 20px; border-radius: 10px 10px 0 0; text-align: center; margin: -20px -20px 20px;">
          <h2 style="color: white; margin: 0; font-size: 20px;">✅ Due Diligence Approved — Action Required</h2>
        </div>
        <p style="color: #64748b;">Dear Admin,</p>
        <p style="color: #64748b;">
          The external Due Diligence process for investor <strong>{{investorName}}</strong> has been fully approved by the assigned solicitor.
          The investor has now been advanced to the <strong>Due Diligence Approved</strong> status.
        </p>
        <div style="background: #f0fdf4; border: 1px solid #bbf7d0; padding: 16px 20px; border-radius: 8px; margin: 20px 0;">
          <p style="margin: 0 0 8px; font-weight: bold; color: #166534;">📋 Investor Details</p>
          <p style="margin: 4px 0; color: #166534;"><strong>Name:</strong> {{investorName}}</p>
          <p style="margin: 4px 0; color: #166534;"><strong>Email:</strong> {{investorEmail}}</p>
          <p style="margin: 4px 0; color: #166534;"><strong>Status:</strong> Due Diligence Approved</p>
        </div>
        <div style="background: #eff6ff; border: 1px solid #bfdbfe; padding: 16px 20px; border-radius: 8px; margin: 20px 0;">
          <p style="margin: 0 0 8px; font-weight: bold; color: #1d4ed8;">🎯 Your Next Step</p>
          <p style="margin: 0; color: #1d4ed8;">Please log in and upload the <strong>Subscription Letter</strong> for this investor to continue with their onboarding. Once uploaded and sent, the investor will be notified to sign.</p>
        </div>
        <p style="text-align: center; margin-top: 30px;">
          <a href="{{appUrl}}/app/investors/{{investorId}}" style="background: #0f172a; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: bold;">Open Investor Profile →</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus.</p>
      </div>
    `,
    sampleVariables: {
      investorName: 'John Investor',
      investorEmail: 'investor@example.com',
      investorId: 'abc-123',
      appUrl: 'http://localhost:5173',
      year: '2026',
    },
  },
  {
    key: 'funds-transfer-admin',
    label: 'Funds Transfer Action Required',
    description:
      'Notifies administrators when a solicitor has transferred funds and they need to verify receipt.',
    fromName: 'Aurus Finance',
    subject: 'Action Required: Verify Funds Transfer for {{investorName}}',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <div style="background: #0f172a; padding: 24px 20px; border-radius: 10px 10px 0 0; text-align: center; margin: -20px -20px 20px;">
          <h2 style="color: white; margin: 0; font-size: 20px;">💰 Funds Transfer — Verification Required</h2>
        </div>
        <p style="color: #64748b;">Dear Admin,</p>
        <p style="color: #64748b;">
          The assigned solicitor for <strong>{{investorName}}</strong> has confirmed that the investment funds have been transferred to the administrator account.
        </p>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 16px 20px; border-radius: 8px; margin: 20px 0;">
          <p style="margin: 0 0 8px; font-weight: bold; color: #0f172a;">📋 Investor Details</p>
          <p style="margin: 4px 0; color: #475569;"><strong>Name:</strong> {{investorName}}</p>
          <p style="margin: 4px 0; color: #475569;"><strong>Email:</strong> {{investorEmail}}</p>
          <p style="margin: 4px 0; color: #475569;"><strong>New Status:</strong> Funds Transferred to Admin</p>
        </div>
        <div style="background: #eff6ff; border: 1px solid #bfdbfe; padding: 16px 20px; border-radius: 8px; margin: 20px 0;">
          <p style="margin: 0 0 8px; font-weight: bold; color: #1e40af;">🎯 Required Action</p>
          <p style="margin: 0; color: #1e40af;">Please verify the receipt of these funds in the administrator bank account and confirm the transfer in the portal to move the investor to the final onboarding stage.</p>
        </div>
        <p style="text-align: center; margin-top: 30px;">
          <a href="{{appUrl}}/app/investors/{{investorId}}" style="background: #0f172a; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: bold;">Verify in Portal →</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus Finance.</p>
      </div>
    `,
    sampleVariables: {
      investorName: 'Sarah Investor',
      investorEmail: 'sarah@example.com',
      investorId: 'inv-999',
      appUrl: 'http://localhost:5173',
      year: '2026',
    },
  },
  {
    key: 'subscription-countersign-request-admin',
    label: 'Subscription Countersign Request (Admin)',
    description: 'Sent to administrators after an investor signs the subscription pack.',
    fromName: 'Aurus Investor Portal',
    subject: 'Action Required: Countersign subscription for {{investorName}}',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
        <div style="background: #0f172a; border-radius: 10px; padding: 28px 24px; text-align: center; margin-bottom: 24px;">
          <h2 style="color: #ffffff; margin: 0 0 6px 0; font-size: 22px;">Admin Signature Required</h2>
          <span style="display: inline-block; background: rgba(255,255,255,0.15); color: #93c5fd; font-size: 12px; font-weight: 600; padding: 4px 12px; border-radius: 20px; letter-spacing: 0.05em;">Phase 3: Subscription</span>
        </div>
        <p style="color: #475569; margin: 0 0 12px;">Dear Admin,</p>
        <p style="color: #475569; margin: 0 0 18px;">Investor <strong>{{investorName}}</strong> has successfully signed their subscription pack.</p>
        <p style="color: #475569; margin: 0 0 20px;">Please countersign the documents now to move the investor to the funding stage.</p>
        <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 10px; padding: 16px 18px; margin-bottom: 22px;">
          <p style="margin: 0; color: #1e40af; font-size: 14px;"><strong>Next step:</strong> Review the investor's profile and complete the digital countersignature.</p>
        </div>
        <p style="text-align: center; margin: 28px 0 20px;">
          <a href="{{appUrl}}/app/investors/{{investorId}}" style="background: #0f172a; color: white; padding: 13px 30px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: 600;">Open Investor Profile</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus. Staff Portal.</p>
      </div>
    `,
    sampleVariables: {
      investorName: 'Sarah Investor',
      investorId: 'inv-123',
      appUrl: 'http://localhost:5173',
      year: '2026',
    },
  },
  {
    key: 'subscription-signature-reminder',
    label: 'Subscription Signature Reminder',
    description: 'Manual reminder sent to investors who have yet to sign their subscription pack.',
    fromName: 'Aurus Investor Portal',
    subject: 'Follow-up: Subscription Documents Awaiting Your Signature',
    htmlBody: `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
        <div style="background: #0f172a; border-radius: 10px; padding: 28px 24px; text-align: center; margin-bottom: 24px;">
          <h2 style="color: #ffffff; margin: 0 0 6px 0; font-size: 22px;">Signature Reminder</h2>
          <span style="display: inline-block; background: rgba(255,255,255,0.15); color: #93c5fd; font-size: 12px; font-weight: 600; padding: 4px 12px; border-radius: 20px; letter-spacing: 0.05em;">Action Required</span>
        </div>
        <p style="color: #475569; margin: 0 0 12px;">Dear <strong>{{fullName}}</strong>,</p>
        <p style="color: #475569; margin: 0 0 18px;">We are following up on the subscription documents that were recently sent to you via Zoho Sign.</p>
        <p style="color: #475569; margin: 0 0 20px;">Our records show that these documents are still awaiting your digital signature. Please complete the signing process at your earliest convenience to proceed with your investment.</p>
        <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 10px; padding: 16px 18px; margin-bottom: 22px;">
          <p style="margin: 0; color: #1e40af; font-size: 14px;"><strong>How to sign:</strong> Check your email for a message from Zoho Sign or log in to the Aurus portal to access the documents.</p>
        </div>
        <p style="text-align: center; margin: 28px 0 20px;">
          <a href="{{appUrl}}/app/onboarding" style="background: #0f172a; color: white; padding: 13px 30px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: 600;">Open Investor Portal</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; {{year}} Aurus. Investor Portal.</p>
      </div>
    `,
    sampleVariables: {
      fullName: 'Investor Name',
      appUrl: 'http://localhost:5173',
      year: '2026',
    },
  },
];

export const MAIL_TEMPLATE_DEFINITION_MAP = Object.fromEntries(
  MAIL_TEMPLATE_DEFINITIONS.map((template) => [template.key, template]),
) as Record<MailTemplateKey, MailTemplateDefinition>;

export function isMailTemplateKey(value: string): value is MailTemplateKey {
  return Object.prototype.hasOwnProperty.call(
    MAIL_TEMPLATE_DEFINITION_MAP,
    value,
  );
}
