# Optional dashboard link

SHORTAGE_DASHBOARD_URL may be unset, empty or whitespace for local development.
No URL is substituted. A configured value must be a valid HTTPS URL without
embedded credentials. The request always includes dashboard_url as a string:
the validated URL when configured, otherwise an empty string. Keeping the key
also preserves the template parameter contract.

In Bird's inventory-shortage-alert template, replace the existing dashboard
button/link block with the contents of bird-dashboard-link.liquid. Preserve
the existing button styling inside the nonblank branch as appropriate. Liquid
empty strings are truthy: use the explicit blank comparison, not merely
`{% if dashboard_url %}`. The fallback tells recipients to open Sygkro manually.
Apply the same conditional to the plain-text alternative, using the raw URL
instead of the HTML anchor. Leave the other six parameters and inventory loops
unchanged. Preview both an empty dashboard_url and a real configured HTTPS URL
before publishing the template.

The remote template source is not stored in this repository. This snippet is
the required edit; it has not been applied or published in Bird. No deployment
or email send was performed. Existing frozen requests retain their original
parameters on retry. The inline connectivity test remains an inline email.

This update supersedes the mandatory-dashboard configuration statements in
bird-template-audit.md. Missing dashboard configuration no longer blocks test,
process or polling; a nonempty invalid URL still fails validation.
