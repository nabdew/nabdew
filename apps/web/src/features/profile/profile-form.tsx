'use client';

import { ActionForm } from '@/components/shared/action-form';
import { LongField, TextField } from '@/components/shared/form-field';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import type { FormAction } from '@/lib/action-state';
import type { User } from '@/lib/types';

const timezones = [
  'UTC',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'Africa/Cairo',
  'Asia/Dubai',
  'Asia/Karachi',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney'
];

const locales = [
  ['en', 'English'],
  ['ar', 'العربية'],
  ['de', 'Deutsch'],
  ['fr', 'Français'],
  ['es', 'Español']
] as const;

export function ProfileForm({ user, action }: { user: User; action: FormAction }) {
  const timezone = user.profile?.timezone ?? 'UTC';
  const knownTimezone = timezones.includes(timezone);

  return (
    <ActionForm action={action} submit="Save profile">
      <FieldGroup>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Full name"
            name="name"
            defaultValue={user.name}
            autoComplete="name"
            required
            minLength={2}
            maxLength={80}
          />
          <TextField
            label="Email"
            name="email"
            type="email"
            defaultValue={user.email}
            readOnly
            disabled
            description="Email changes are not part of this release."
          />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Job title"
            name="jobTitle"
            defaultValue={user.profile?.jobTitle ?? ''}
            placeholder="Product designer"
            maxLength={80}
          />
          <TextField
            label="Company"
            name="company"
            defaultValue={user.profile?.company ?? ''}
            placeholder="Independent"
            maxLength={80}
          />
        </div>

        <Field>
          <FieldLabel htmlFor="timezone">Timezone</FieldLabel>
          <select
            id="timezone"
            name="timezone"
            key={timezone}
            defaultValue={knownTimezone ? timezone : 'UTC'}
            className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20"
          >
            {!knownTimezone && <option value={timezone}>{timezone}</option>}
            {timezones.map((zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
          <FieldDescription>Used for dates and future notifications.</FieldDescription>
        </Field>

        <Field>
          <FieldLabel htmlFor="locale">Language</FieldLabel>
          <select
            id="locale"
            name="locale"
            key={user.profile?.locale ?? 'en'}
            defaultValue={user.profile?.locale ?? 'en'}
            className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20"
          >
            {locales.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>

        <LongField
          label="Bio"
          name="bio"
          defaultValue={user.profile?.bio ?? ''}
          placeholder="A sentence or two about the work you do."
          maxLength={500}
          description={`${(user.profile?.bio ?? '').length}/500 characters`}
        />
      </FieldGroup>
    </ActionForm>
  );
}
