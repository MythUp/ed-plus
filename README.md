# ED+ - EcoleDirecte helper

Chrome Manifest V3 extension that recalculates averages from the visible DOM on EcoleDirecte Grades pages and lets you hide workspaces. It does not call EcoleDirecte APIs or transmit personal data.

## Setup

1. In Chrome, open `chrome://extensions` and enable Developer mode.
2. Select **Load unpacked** and choose this extension's directory.
3. Open an EcoleDirecte Grades or Workspaces page.
4. Use the popup switch to enable or disable the extension on already-open matching pages without reloading. The setting is stored locally. Disabling restores the original display and removes temporary grades.
5. On a Grades page, use **x/20** beside the tabs to toggle normalized grade display. Its state is remembered. The original EcoleDirecte display is used by default; averages are always calculated on a scale of 20.
6. On the Workspaces page, use **×** to hide a workspace. The **Hidden workspaces** menu under **Other workspaces** contains restore buttons. The list is stored locally.
7. Click **+** beside a subject's grades to add a temporary grade. Enter the grade, maximum and coefficient. It remains until the page is reloaded or the extension is disabled.
8. **Clear saved data** in the popup resets the x/20 preference and restores hidden workspaces, while preserving the enabled/disabled setting.

The extension ignores non-significant grades displayed in parentheses and uses grade and subject coefficients.

## Localization

The interface defaults to English and automatically uses French when the browser language is French. Localized messages are in `_locales/en` and `_locales/fr`.

## Tests

Run `node --test tests/calculator.test.js` with Node.js installed.
