# Clinical workspace setup

Use **Doctor → Prescriptions & scans** to compose and issue a prescription for a visit. An administrator can add the clinic’s verified medicine entries under **Clinical settings**. Each catalogue entry links its generic name with an optional brand, strength and form. Staff can enter a medicine manually when the catalogue has no match. The prescription output keeps the generic name first and includes the signed-in prescriber’s name, designation and registration number.

The language selector supports English and 14 Indian languages for output labels, timing and selected meal instructions. Enter the dose, duration and any free-text directions as they should appear in the patient’s copy. The print layout has a space for the prescriber’s signature. Scans accept PDF, JPEG and PNG up to 5 MB and are stored in the private `BUCKET` binding.

## WhatsApp Business

Set the following variables in the Site’s runtime settings. Store `WA_ACCESS_TOKEN` as a secret.

| Variable | Value |
| --- | --- |
| `WA_GRAPH_VERSION` | Graph API version enabled for the clinic’s Meta app |
| `WA_PHONE_NUMBER_ID` | Cloud API phone number ID |
| `WA_ACCESS_TOKEN` | Access token with WhatsApp messaging permission |
| `WA_TEMPLATE_LANGUAGE` | Approved locale code for both ready notices |
| `WA_RX_READY_TEMPLATE` | Approved prescription-ready utility template name |
| `WA_LAB_READY_TEMPLATE` | Approved lab-report-ready utility template name |

Use approved ready-notice templates with static text and zero parameters. Record the patient’s consent and verify the callback number before selecting a notice on prescription issue or lab scan intake. Those events create and attempt to deliver the corresponding notice. The activity list distinguishes provider acceptance, explicit rejection and unconfirmed outcomes. A provider acceptance confirms the request reached Meta. The separate WhatsApp prescription text box is for clinician review and manual copying.

[Meta WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview)

## Masked callback

Configure `EXOTEL_SID`, `EXOTEL_KEY`, `EXOTEL_TOKEN`, `EXOTEL_CLINIC_PHONE`, and `EXOTEL_VIRTUAL_NUMBER` with the clinic’s Exotel account, clinic line and assigned ExoPhone. Use E.164 numbers for both phone variables. Store the API key and token as secrets. `EXOTEL_HOST` can be set to the clinic account’s supported Exotel host, `api.exotel.com` or `api.in.exotel.com`.

Request a callback from a visit after verifying its saved number. Exotel calls the clinic line first and connects the patient using the assigned virtual caller ID. The request disables recording.

[Exotel Connect Two Numbers](https://developer.exotel.com/docs/voice-v1/api-reference/connect-two-numbers)

## ABDM sandbox

**Clinical settings** tracks M1 ABHA registration and verification, M2 provider-side record sharing, and M3 consent-based record retrieval. Record the sandbox test reference after each milestone passes. Issued prescriptions with a clinic patient ID can be downloaded as a FHIR R4 document for sandbox validation. The export uses the clinic’s local patient identifier. Live exchange requires the clinic’s ABDM onboarding, consent-flow integration and sandbox sign-off.

[National Health Authority HIP and HIU guidelines](https://abdm.gov.in/strapicms/uploads/HIP_HIU_Guidelines_f85df336ec.pdf#page=9) · [NRCeS prescription record profile](https://nrces.in/ndhm/fhir/r4/6.5.0/StructureDefinition-PrescriptionRecord.html)
