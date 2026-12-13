export interface Template {
  key: string;
  name: string;
  subject: string;
  body: string;
}

export const EMAIL_TEMPLATES: Template[] = [
  {
    key: "first",
    name: "First follow-up",
    subject: "Great speaking with you, {first}",
    body:
      "Hi {first},\n\nThank you for your time today. As promised, I'm following up with a quick summary of how we help {company} get more mortgage leads.\n\nWould you have 15 minutes this week to go over the details?\n\nBest regards,\nAMZ Leads",
  },
  {
    key: "noreach",
    name: "Couldn't reach you",
    subject: "Tried to reach you, {first}",
    body:
      "Hi {first},\n\nI tried calling you today but couldn't get through. When is a good time to connect? You can reply to this email with a time that works for you.\n\nBest regards,\nAMZ Leads",
  },
  {
    key: "confirm",
    name: "Meeting confirmation",
    subject: "Meeting confirmed – {date}",
    body:
      "Hi {first},\n\nThis is a quick confirmation of our meeting on {date}. We'll walk you through how we can grow {company}'s pipeline.\n\nIf anything changes, just reply to this email.\n\nSee you then,\nAMZ Leads",
  },
  {
    key: "after",
    name: "After the meeting",
    subject: "Thank you for meeting with us, {first}",
    body:
      "Hi {first},\n\nThanks again for meeting with us. Here's a short recap of what we discussed and the next steps for {company}.\n\nLet me know if you have any questions.\n\nBest regards,\nAMZ Leads",
  },
  {
    key: "proposal",
    name: "Proposal follow-up",
    subject: "Following up on your proposal",
    body:
      "Hi {first},\n\nI wanted to follow up on the proposal we sent for {company}. Do you have any questions, or would you like to hop on a quick call to finalize?\n\nBest regards,\nAMZ Leads",
  },
  {
    key: "checkin",
    name: "Gentle check-in",
    subject: "Checking in, {first}",
    body:
      "Hi {first},\n\nJust checking in to see how things are going at {company}. Is there anything we can help with right now?\n\nBest regards,\nAMZ Leads",
  },
];

export const SMS_TEMPLATES: Template[] = [
  { key: "noreach", name: "Couldn't reach you", subject: "", body: "Hi {first}, this is AMZ Leads. I tried calling you today – when is a good time to talk?" },
  { key: "follow", name: "Follow-up", subject: "", body: "Hi {first}, just following up on our conversation about {company}. Do you have a few minutes this week?" },
  { key: "reminder", name: "Meeting reminder", subject: "", body: "Hi {first}, a friendly reminder of our meeting on {date}. Reply here if you need to reschedule." },
  { key: "installment", name: "Installment reminder", subject: "", body: "Hi {first}, a quick reminder that your next installment is due. Let us know if you have any questions." },
  { key: "video", name: "Video verification", subject: "", body: "Hi {first}, to finish setting up your account we need a short video verification. When can you do it?" },
  { key: "thanks", name: "Thank you", subject: "", body: "Hi {first}, thank you for working with AMZ Leads! We're glad to have {company} on board." },
];
