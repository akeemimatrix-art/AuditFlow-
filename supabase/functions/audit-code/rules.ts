// Rule packs, version 1. Presence checks only look at the uploaded files.
type Add = (category: string, penalty: number, title: string, path: string, line: number, snippet: string) => void;

export function packChecks(files: Record<string, string>, add: Add): string[] {
  const paths = Object.keys(files);
  const web = paths.filter((p) => /\.(html|jsx|tsx|vue|svelte)$/i.test(p));
  if (!web.length) return [];
  const code = paths.filter((p) => !/lock\.json$/.test(p)).map((p) => files[p]).join('\n');
  const has = (re: RegExp) => re.test(code) || paths.some((p) => re.test(p));
  const missing = (cat: string, penalty: number, title: string) => add(cat, penalty, title, '(project)', 0, 'Not found in the uploaded files');

  if (!has(/privacy[-_ ]?(policy|notice)|\/privacy\b/i)) missing('Legal', 10, 'LC-01 No privacy policy found');
  if (!has(/terms[-_ ]?(of[-_ ]?(service|use)|and[-_ ]?conditions)|\/terms\b/i)) missing('Legal', 8, 'LC-02 No terms of service found');
  if (has(/stripe|paypal|paystack|flutterwave|obpay|checkout/i) && !has(/refund/i)) missing('Legal', 8, 'LC-03 Payments but no refund policy found');
  const trackers = [...new Set((code.match(/googletagmanager|google-analytics|gtag\(|fbq\(|hotjar|mixpanel|segment\.com|clarity\.ms|posthog/gi) ?? []).map((t) => t.toLowerCase()))];
  if (trackers.length) {
    add('Legal', 2, 'LC-08 Trackers in use: list them in the privacy policy', '(project)', 0, trackers.join(', '));
    if (!has(/cookie[-_ ]?policy/i)) missing('Legal', 6, 'LC-04 Trackers but no cookie policy found');
    if (!has(/cookie[-_ ]?(consent|banner)|CookieConsent|cookiebot/i)) missing('Legal', 8, 'LC-05 Trackers but no cookie consent banner found');
  }
  if (!has(/mailto:|tel:|contact[-_ ]?us|\/contact\b/i)) missing('Legal', 5, 'LC-16 No business contact details found');
  if (has(/nodemailer|sendgrid|mailchimp|resend\.emails|newsletter/i) && !has(/unsubscribe/i)) missing('Legal', 8, 'LC-18 Email sending but no unsubscribe link found');
  if (has(/signUp\(|createUser|type=["']password/i) && !has(/delete[-_ ]?(my[-_ ]?)?(account|user|data)|deleteUser/i)) missing('Legal', 8, 'LC-20 Accounts but no way to delete them found');

  for (const path of web) {
    const text = files[path];
    for (const m of text.matchAll(/<img\b(?:[^>"'{]|"[^"]*"|'[^']*'|\{[^}]*\})*>/gi)) {
      if (!/\balt\s*=|\{\.\.\./.test(m[0])) add('Legal', 4, 'LC-13 Image without alt text', path, text.slice(0, m.index).split('\n').length, m[0].slice(0, 120));
    }
    if (/<html/i.test(text) && !/name=["']viewport/i.test(text)) add('UI', 8, 'UI-15 Page has no mobile viewport tag', path, 1, 'Add <meta name="viewport">');
  }
  for (const path of paths) {
    if (/\.s?css$/i.test(path) && /text-align:\s*justify/i.test(files[path])) add('UI', 3, 'UI-04 Justified text instead of left-aligned', path, 1, 'text-align: justify');
  }
  if (has(/<button/i) && !has(/:active|\bactive:/)) missing('UI', 4, 'UI-16 No pressed state for buttons found');
  const icons = ['lucide', 'react-icons', 'heroicons', 'font-?awesome', 'material-icons|@mui/icons', 'feather-icons', 'bootstrap-icons'].filter((n) => new RegExp(n, 'i').test(code));
  if (icons.length > 1) add('UI', 4, 'UI-06 More than one icon library', '(project)', 0, icons.join(', '));
  return ['Legal', 'UI'];
}
