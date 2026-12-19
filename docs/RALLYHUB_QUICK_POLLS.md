# RallyHub Polls and Surveys

Brian clarified on 19 December that polls are a standalone RallyHub / Comms Centre feature, not part of bookings. Polls may have several voting questions; a proper survey also allows written responses and provides reporting. This supersedes the earlier one-question and session-poll implementation.

## Workflow
- **Poll:** 1–12 voting questions, each with a single choice or multiple choices, required or optional. Managers draft and open it to the verified club audience. Members can change or withdraw a ballot until closure or the optional deadline. Results timing can be managers only, after voting, live, or after close. One revisable ballot per member.
- **Survey:** 1–12 questions mixing single choice, multiple choice and written feedback. Managers can choose manager-only results or share aggregate results after closing. The results show invited/responded counts, response rate, answered/skipped counts, proportions and top choices per question, and unlabelled written feedback for managers only. Choice percentages are based on people who answered that question; multi-choice totals may exceed 100%.
- Results omit account identifiers and other individual ballots. Written answers can contain identifying text, and responses are privately account-linked to permit updates, so neither tool is presented as truly anonymous. No LLM, email, payments, bookings, approval or attendance actions are involved.

## Architecture and verification
Both use the same standalone Comms Centre questionnaire service and an independent persistence namespace scoped to the verified tenant and club. The new operator view plugs into the existing Polls & Feedback slot and uses the existing CommunicationPoll concepts for questions, status, audience and visibility. Managed records and legacy screens stay unchanged until a hosted integration is approved and verified. Audience is snapshotted at opening and rechecked for each request. Multi-sport by design; no sport or venue logic in the engine. A separate tenant or club cannot access another's results, and audience changes do not grant access to existing questionnaires. Do not mount in My Sessions or any booking surface.

Private durable and independent browser roles verified multi-question voting, revisions, close controls, surveys, written feedback and response metrics. No managed Base44 host, live provider, release, migration or notifications. Before rollout, bind a verified hosted tenant-role and audience adapter, confirm appropriate manager access and retention rules, and connect the existing club communications entry for members. Analysis is aggregate and per-question; no free-text scoring, AI themes, or cross-tabs currently.

Interaction references: [Spond group polls](https://help.spond.com/app/en/articles/112748-poll-in-groups) and [WhatsApp poll updates](https://blog.whatsapp.com/new-updates-to-polls-and-sharing-with-captions-on-whatsapp).
