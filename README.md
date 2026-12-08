<div align="center">
  <img src="build/icon.png" alt="Acora" width="96" height="96">
  <h1>Acora</h1>
  <h3>Just set what you want and your goal.<br>The agent sets clear steps and conditions, and gets it done no matter what.</h3>
  <p>Build harnesses and loops by prompting visually. Runs on your own Claude Code or Codex plan.</p>
  <p>
    <a href="https://github.com/easilyidentified/acora/releases/latest/download/Acora-Setup.exe"><img alt="Download for Windows" src="https://img.shields.io/badge/Download_for_Windows-0067C0?style=for-the-badge&logo=windows&logoColor=white" height="40"></a>
    &nbsp;
    <a href="https://github.com/easilyidentified/acora/releases/latest/download/Acora-Mac-arm64.dmg"><img alt="Download for Mac" src="https://img.shields.io/badge/Download_for_Mac-191919?style=for-the-badge&logo=apple&logoColor=white" height="40"></a>
    <br><sub>Intel Mac? <a href="https://github.com/easilyidentified/acora/releases/latest/download/Acora-Mac-x64.dmg">Get it here</a> · <a href="README.ko.md">한국어</a></sub>
  </p>
  <p>
    <a href="LICENSE"><img alt="license AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-blue"></a>
    <a href="https://github.com/easilyidentified/acora/releases/latest"><img alt="release" src="https://img.shields.io/github/v/release/easilyidentified/acora?label=release"></a>
  </p>
</div>

## The problem

AI models are smart. Getting an agent to finish real work, the same way every time, is still hard.

- You tweak CLAUDE.md, write long prompts, and study harnesses and loops.
- Even so, the agent stops halfway, skips a step, or brings back a different format every run.
- When a scheduled job fails, you don't know until you go and check.
- Often you don't even know which steps to ask for. (Can you honestly say you're pushing AI to its limits?)

In the end, one small task takes more time than doing it yourself.

## The solution

**Run a clear workflow the AI can't help but complete, every time.**

- Break the work down on a canvas and set the conditions for success. AI is actually very good at designing this. All we have to do is put it on a leash so it really carries it out.
- Acora hands the agent one step at a time and doesn't move on until that step's condition is met, so every run follows the same path to the end. Once a workflow works, put it on a schedule, or start from one someone else already built.

Here's what that looks like.

<table>
  <tr>
    <td width="44%">
      <sub>Workflow</sub>
      <h3>Steps you click together</h3>
      Connect nodes for steps, branches and loops. The agent is held to each step in code, and a branch repeats until its condition passes. Same order and same output format on every run.
    </td>
    <td><img src="docs/readme/workflow.gif" alt="Clicking nodes together into steps, a branch and a loop, then asking the agent to draft a workflow" width="100%"></td>
  </tr>
  <tr>
    <td width="44%">
      <sub>Automation</sub>
      <h3>Runs on schedule, in plain sight</h3>
      Run any workflow daily, weekly or every few hours. You see when it ran, and where and why it stopped, so nothing fails silently. Problems that don't need you, the agent handles and keeps going, within what you allow.
    </td>
    <td><img src="docs/readme/automation.gif" alt="A large workflow set to run every day at 04:00, with its run history" width="100%"></td>
  </tr>
  <tr>
    <td width="44%">
      <sub>Community</sub>
      <h3>Start from someone else's steps</h3>
      Still not sure what to do or how? Bring in a workflow that uses expert know-how and knowledge to produce real results, and use it right away. All that's left is a big, ambitious goal and the will to take it on.
    </td>
    <td><img src="docs/readme/community.gif" alt="Opening a shared workflow from Community, filling in its blanks, and running it" width="100%"></td>
  </tr>
</table>

## What I run with it every day

<img src="docs/readme/daily.gif" alt="The skill collection automation: canvas, list and simple views, a run, and the public skill list it updates" width="100%">

<p align="center"><sub>The automation, its canvas, list and simple views, a run, and where the results go.</sub></p>

**Every day at 04:00: collect useful skills from GitHub.**

Find candidates → filter to 50 by fixed rules → write 5 batches in parallel → validate → publish

Result: [the public skill list](https://acora-iljalhae-workflowsskills.pages.dev/#/skills), growing every morning.

Also running:

- One-off jobs that follow a fixed method
  - Research that repeats until every source checks out, quoting the original text for each claim
  - Hypothesis testing (ACH)
  - Rights analysis for real-estate auctions
  - …and more
- Daily automations
  - A PostHog dashboard with only the numbers I care about
  - Tracking the cheapest flights
  - Making and posting Instagram and Threads content, then analyzing how it did
  - …and more

## Install

1. Download the installer from [Releases](https://github.com/easilyidentified/acora/releases/latest).
2. The app isn't code-signed yet. On Windows, click **More info → Run anyway**. On Mac, open **System Settings → Privacy & Security → Open Anyway**.
3. Connect Claude or GPT when the app asks.

You need Windows 10/11 (64-bit) or a Mac, plus a Claude Pro/Max or ChatGPT Plus/Pro plan, or an API key.

## Honest limits

- No code signing yet, so you'll see a warning when installing.
- Your computer needs to be on for scheduled runs.
- No phone app yet.

## Roadmap

- Phone access
- Earnings for people who publish workflows

## License

- [AGPL-3.0](LICENSE). The "Acora" name and logo are trademarks ([TRADEMARKS.md](TRADEMARKS.md)).
- Not affiliated with Anthropic.
- Bugs go to [Issues](https://github.com/easilyidentified/acora/issues), security reports to [SECURITY.md](SECURITY.md).
