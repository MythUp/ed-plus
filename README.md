# ED+

Chrome Manifest V3 extension that recalculates averages from the visible DOM on EcoleDirecte Grades pages, lets you hide workspaces, and downloads Homework attachments as a single ZIP archive. It contacts EcoleDirecte's download endpoint only when the user requests an attachment archive and does not transmit personal data to third parties.

ED+ is an independent project and is not affiliated with Aplim (the company) or EcoleDirecte (its product).

## Setup

1. In Chrome 116 or later, open `chrome://extensions` and enable Developer mode.
2. Select **Load unpacked** and choose this extension's directory.
3. Open an EcoleDirecte Grades or Workspaces page.
4. The extension detects Grades, Workspaces and Members dynamically while navigating the single-page app; no page reload is required. Use the main popup switch to enable or disable the extension, or the individual feature switches to control grade tools, workspace hiding and the random picker. These settings are stored locally.
5. Use **Dark theme** in the popup to switch EcoleDirecte and the popup between light and dark appearances. The theme follows your browser's appearance setting until you choose a theme; your choice is stored locally. In dark mode, inline homework highlights and text colors are adjusted only when needed to preserve readable contrast.
6. On a Grades page, use **x/20** beside the tabs to toggle normalized grade display. Its state is remembered. The original EcoleDirecte display is used by default; averages are always calculated on a scale of 20.
7. On the Workspaces page, use **×** to hide a workspace. The **Hidden workspaces** menu under **Other workspaces** contains restore buttons. The list is stored locally.
8. Click **+** beside a subject's grades to add a temporary grade. Enter the grade, maximum and coefficient. It remains until the page is reloaded or the extension is disabled.
9. Enable **Send messages with Ctrl+Enter** in the popup to submit a message from its compose form with Ctrl+Enter. This preference is off by default and requires the extension to be enabled.
10. On a workspace's **Members** page, use the random picker to select member categories, choose whether drawn members return to the pool, and toggle the card-highlight animation. When enabled, it scrolls through a random-length sequence of eligible members before stopping at the selected person. Settings and draw history are stored locally for each workspace. The picker selects from the full member list.
11. In the popup, use **Download all attachments** to enable or hide the bulk-download buttons. On the **Homework** page, click **Download all** in an attachment group to download one ZIP containing every attached file. Its name includes the subject and date (`EcoleDirecte_Matière_Date.zip`). The button appears only for groups that contain attachments.
12. Use the trash icon beside a feature switch to clear only that module's saved data without changing its activation switch. **Clear saved data** resets all module data and restores hidden workspaces while preserving activation switches and the theme preference.

The extension ignores non-significant grades displayed in parentheses and uses grade and subject coefficients.

## Localization

The interface defaults to English and automatically uses French when the browser language is French. Localized messages are in `_locales/en` and `_locales/fr`.

## Tests

Run `node --test tests/*.test.js` with Node.js installed.
