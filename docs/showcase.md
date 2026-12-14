# Manuscript product tour

**English** · [简体中文](showcase.zh-CN.md) · [Project README](../README.md)

The original high-fidelity UI runs locally with a fictional meeting on technology transfer and financing at Shanghai Tech Bank. The [agenda](../ui-preview/public/demo/agenda.txt), [prepared remarks](../ui-preview/public/demo/remarks.txt), [event record](../ui-preview/public/demo/event-record.txt), and [meeting team’s correction](../ui-preview/public/demo/attendance-update.txt) are available to read alongside the screens.

## Activity and preparation

The activity record separates the spoken agenda from writing preferences and reference files. The confirmed speaker’s remarks are associated with the opening address. The event record describes what took place. For example, it supports a financing consultation about materials purchases, acceptance and collections, and records that the bank did not accept a credit application at the meeting.

![Activity agenda and Party-building register control](images/activity-agenda.png)

![Reference materials with a recognized speech author](images/activity-materials.png)

Choose the corresponding preparation card for [the host’s identity](images/prep-host.png), [the speaker and time limit](images/prep-speech.png), or [the news length and editorial series](images/prep-news.png). The cards open the matching example manuscript.

## Draft review

The sample correction changes an external guest’s title from Director’s Assistant to Deputy Director. The current attendance sheet also confirms the guest’s form of address. The version-diff control draws underlines under changed wording. The yellow honorific opens a separate explanation of the conflicting records. Closing that explanation leaves the review marker in place.

![Version difference and honorific source](images/manuscript-review.png)

[Version bookmarks](images/version-bookmarks.png) jump to the first or revised manuscript. Selecting part of the revised title shows the supporting agenda entry and the meeting team’s correction. The selection can be quoted into the conversation composer.

![Selected passage with its evidence popover](images/selection-evidence.png)

The [host script](../ui-preview/public/demo/host-v2.txt) uses the invited guests’ full roles at the introduction, then shorter forms during the handover. The host keeps the remarks with their speaker and avoids presenting an unsupported outcome. The [speech](../ui-preview/public/demo/speech.txt) stays within the speaker’s remit. The [news example](../ui-preview/public/demo/news.txt) describes the cash-flow discussion as consultation.

## Editable Word

[Download the editable host script](../ui-preview/public/demo/host-v2.docx). The archived formatter receives the same clean text shown by the example. It sets A4 margins, Chinese title and body fonts, 28-point line spacing, 32-point first-line indentation, and a page-number field. The image below is the page printed to a local PDF from WPS.

![Real clean DOCX rendered in WPS](images/word-host-v2.png)

## Certificate access

[Access screen](images/certificate-access.png) · [Certificate list](images/certificate-management.png) · [Registration fields and administrator flag](images/certificate-registration.png)

The screens show the original certificate UI in preview mode. The [independent enrollment modules](../govwriter_legacy/README.md) register and bind an authorized device, verify possession of the device key and issue a client certificate. Integration with an actual ingress and identity registry is a deployment task.
