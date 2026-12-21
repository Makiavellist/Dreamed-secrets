# Dreamed Secrets

Foundry VTT 13.351 · Pathfinder 1e 11.x · English

## Install in Foundry

In **Setup → Add-on Modules → Install Module**, paste the entire line below into **Manifest URL** and click **Install**.

```text
https://github.com/Makiavellist/Dreamed-secrets/releases/latest/download/module.json
```

> **“Unexpected token '<'” or “DOCTYPE” during installation?** GitHub’s `/blob/main/module.json` address opens an HTML page. Clear the Manifest URL field and paste the line above. You can also right-click [the direct manifest link](https://github.com/Makiavellist/Dreamed-secrets/releases/latest/download/module.json) and choose **Copy Link**.

Enable **Dreamed Secrets** in Manage Modules. No additional modules are required. For manual installation, extract the release ZIP into `Data/modules/dreamed-secrets/` so that folder directly contains `module.json`.

## At the table

1. Give a PF1 character a feat named **Dreamed Secrets** or **Dreamed Secret**. The module assumes the GM has checked feat prerequisites. Enable a divine spellbook and give the player access to PF1's Spells compendium.
2. Rest for at least eight hours using the PF1 rest dialog. The active player who owns the character gets the prompt. The active GM can choose when no owner is connected. Advancing the clock alone does not grant a selection.
3. Filter each list by name. Choose two different spells below the selected divine book’s highest castable level, measured using wizard levels. Multiclass characters choose a book. For custom books without tradition data, confirm the book is divine.
4. Look for **☾ … [Dreamed]** in the spellbook. Spontaneous casters know the spells automatically. Prepared casters assign preparations as usual. Check the sheet’s spell filters if unprepared spells are hidden.
5. Cast using the normal PF1 spell action. The module checks Will against DC 20 after the casting dialog. A successful save continues through PF1. **On failure the attempt spends its slot or prepared use**, adds 1d2 Wisdom damage and stops the spell. The selection remains. This campaign uses that slot rule for the [Dreamed Secrets feat](https://aonprd.com/FeatDisplay.aspx?ItemName=Dreamed%20Secrets).

A new qualifying rest replaces the old selection window. Otherwise the choices expire after 24 hours of Foundry world time. Advance world time during play. Cancelling leaves the rest choice open. Click **☾ Dreamed Secrets** on the character sheet to resume or change spells. For a custom sheet, use an owned character token and this script macro.

```js
await game.modules.get("dreamed-secrets").api.pick(canvas.tokens.controlled[0]?.actor ?? game.user.character);
```

## GM notes

A change without an open rest choice requires an illegal-change confirmation. Only a committed change queues a private GM notice with the player, character, world time and spell changes. The active GM sends a silent blind whisper to GM accounts, including when reconnecting. The player sees no notice in normal play. Like other client-side modules this is not tamper-proof. Actor owners can inspect pending flags and the source is public. No information leaves the Foundry world.

Changing spells does not extend an unexpired window. An override without an active window starts a new 24 hours. Normal spell copies are untouched. Use linked world characters for automatic cleanup and offline notices. Custom actions that bypass PF1's ActionUse pipeline are unsupported.

## Verification

Run `node --test` with Node 24. Tests simulate the Foundry environment. Before a session, try one prepared and one spontaneous character in a test world. Check the dialog at eight hours, cancel and resume, verify a failed cast against the slot and Wisdom fields, then check the GM and player chat views after a repick. Advance world time by 24 hours to verify removal.

The module reads spell data from the installed PF1 system. No compendium content is included.
