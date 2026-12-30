-- Reference data. Prices and retention periods are starting points an administrator can change.

insert into app.settings (key, value, description) values
  ('demonstration_mode', 'false', 'True only in a demonstration. Allows fictional members to exist.'),
  ('report_response_hours', '{"emergency": 1, "urgent": 12, "routine": 48}', 'Target hours to first review, by priority.'),
  ('removal_hours', '{"down": 48, "again": 24}', 'Hours by which an intimate picture is down after a report by the person in it, at most 48 by law, and to look again if they question the answer.'),
  ('cooling_off_days', '14', 'Statutory cooling-off period at the start of a subscription and on annual renewal.'),
  ('reminder_lead_days', '{"month": 7, "year": 21}', 'How far ahead of a payment a reminder notice is sent.'),
  ('deletion_grace_days', '30', 'Days a member can change their mind after asking for deletion.'),
  ('verification_valid_days', '730', 'How long a successful identity and age check lasts.'),
  ('exchange_rates', '{"EUR": 0.87}', 'Pounds for one unit of each other currency. Used only to add up revenue, never to charge anybody.'),
  ('photo_review', '"manual"', 'manual: a person approves each photograph before others see it. automatic: only duplicates wait.');

insert into app.areas (id, names, regions, country, latitude, longitude, position) values
  ('london', '{"en":"London","es":"Londres"}', '{"en":"Greater London","es":"Gran Londres"}', 'GB', 51.5, -0.1, 1),
  ('manchester', '{"en":"Manchester"}', '{"en":"North West England","es":"Noroeste de Inglaterra"}', 'GB', 53.5, -2.2, 2),
  ('edinburgh', '{"en":"Edinburgh","es":"Edimburgo"}', '{"en":"Scotland","es":"Escocia"}', 'GB', 56.0, -3.2, 3),
  ('birmingham', '{"en":"Birmingham"}', '{"en":"West Midlands","es":"Midlands Occidentales"}', 'GB', 52.5, -1.9, 4),
  ('bristol', '{"en":"Bristol"}', '{"en":"South West England","es":"Suroeste de Inglaterra"}', 'GB', 51.5, -2.6, 5),
  ('bath', '{"en":"Bath"}', '{"en":"South West England","es":"Suroeste de Inglaterra"}', 'GB', 51.4, -2.4, 10),
  ('belfast', '{"en":"Belfast"}', '{"en":"Northern Ireland","es":"Irlanda del Norte"}', 'GB', 54.6, -5.9, 10),
  ('brighton', '{"en":"Brighton"}', '{"en":"South East England","es":"Sureste de Inglaterra"}', 'GB', 50.8, -0.1, 10),
  ('cambridge', '{"en":"Cambridge"}', '{"en":"East of England","es":"Este de Inglaterra"}', 'GB', 52.2, 0.1, 10),
  ('cardiff', '{"en":"Cardiff"}', '{"en":"Wales","es":"Gales"}', 'GB', 51.5, -3.2, 10),
  ('cornwall', '{"en":"Cornwall","es":"Cornualles"}', '{"en":"South West England","es":"Suroeste de Inglaterra"}', 'GB', 50.4, -4.9, 10),
  ('cotswolds', '{"en":"The Cotswolds","es":"Los Cotswolds"}', '{"en":"South West England","es":"Suroeste de Inglaterra"}', 'GB', 51.8, -1.8, 10),
  ('glasgow', '{"en":"Glasgow"}', '{"en":"Scotland","es":"Escocia"}', 'GB', 55.9, -4.3, 10),
  ('kent', '{"en":"Kent"}', '{"en":"South East England","es":"Sureste de Inglaterra"}', 'GB', 51.2, 0.7, 10),
  ('leeds', '{"en":"Leeds"}', '{"en":"Yorkshire"}', 'GB', 53.8, -1.5, 10),
  ('liverpool', '{"en":"Liverpool"}', '{"en":"North West England","es":"Noroeste de Inglaterra"}', 'GB', 53.4, -3.0, 10),
  ('newcastle', '{"en":"Newcastle"}', '{"en":"North East England","es":"Noreste de Inglaterra"}', 'GB', 55.0, -1.6, 10),
  ('nottingham', '{"en":"Nottingham"}', '{"en":"East Midlands","es":"Midlands Orientales"}', 'GB', 53.0, -1.1, 10),
  ('oxford', '{"en":"Oxford"}', '{"en":"South East England","es":"Sureste de Inglaterra"}', 'GB', 51.8, -1.3, 10),
  ('sheffield', '{"en":"Sheffield"}', '{"en":"Yorkshire"}', 'GB', 53.4, -1.5, 10),
  ('surrey', '{"en":"Surrey"}', '{"en":"South East England","es":"Sureste de Inglaterra"}', 'GB', 51.2, -0.4, 10),
  ('york', '{"en":"York"}', '{"en":"Yorkshire"}', 'GB', 54.0, -1.1, 10),
  ('dublin', '{"en":"Dublin","es":"Dublín"}', '{"en":"Leinster"}', 'IE', 53.3, -6.3, 20),
  ('madrid', '{"en":"Madrid"}', '{"en":"Community of Madrid","es":"Comunidad de Madrid"}', 'ES', 40.4, -3.7, 21),
  ('barcelona', '{"en":"Barcelona"}', '{"en":"Catalonia","es":"Cataluña"}', 'ES', 41.4, 2.2, 22),
  ('valencia', '{"en":"Valencia"}', '{"en":"Valencian Community","es":"Comunidad Valenciana"}', 'ES', 39.5, -0.4, 23),
  ('seville', '{"en":"Seville","es":"Sevilla"}', '{"en":"Andalusia","es":"Andalucía"}', 'ES', 37.4, -6.0, 24),
  ('malaga', '{"en":"Málaga"}', '{"en":"Andalusia","es":"Andalucía"}', 'ES', 36.7, -4.4, 25),
  ('palma', '{"en":"Palma"}', '{"en":"Balearic Islands","es":"Islas Baleares"}', 'ES', 39.6, 2.7, 26),
  ('bilbao', '{"en":"Bilbao"}', '{"en":"Basque Country","es":"País Vasco"}', 'ES', 43.3, -2.9, 27),
  ('paris', '{"en":"Paris","es":"París"}', '{"en":"Île-de-France","es":"Isla de Francia"}', 'FR', 48.9, 2.3, 30),
  ('lisbon', '{"en":"Lisbon","es":"Lisboa"}', '{"en":"Lisbon","es":"Lisboa"}', 'PT', 38.7, -9.1, 31),
  ('milan', '{"en":"Milan","es":"Milán"}', '{"en":"Lombardy","es":"Lombardía"}', 'IT', 45.5, 9.2, 32),
  ('amsterdam', '{"en":"Amsterdam","es":"Ámsterdam"}', '{"en":"North Holland","es":"Holanda Septentrional"}', 'NL', 52.4, 4.9, 33),
  ('geneva', '{"en":"Geneva","es":"Ginebra"}', '{"en":"Geneva","es":"Ginebra"}', 'CH', 46.2, 6.1, 34);

insert into app.interests (slug, category, position)
select slug, category, row_number() over ()::integer from (values
  ('contemporary_art', 'culture'), ('architecture', 'culture'), ('theatre', 'culture'), ('opera', 'culture'),
  ('ballet', 'culture'), ('cinema', 'culture'), ('literature', 'culture'), ('photography', 'culture'),
  ('live_music', 'culture'), ('jazz', 'culture'), ('museums', 'culture'), ('design', 'culture'),
  ('fashion', 'culture'), ('antiques', 'culture'),
  ('fine_dining', 'table'), ('cooking', 'table'), ('wine', 'table'), ('cocktails', 'table'),
  ('coffee', 'table'), ('baking', 'table'), ('markets', 'table'),
  ('slow_travel', 'travel'), ('city_breaks', 'travel'), ('rail_journeys', 'travel'), ('islands', 'travel'),
  ('road_trips', 'travel'), ('mountains', 'travel'),
  ('sailing', 'outdoors'), ('hiking', 'outdoors'), ('skiing', 'outdoors'), ('riding', 'outdoors'),
  ('gardens', 'outdoors'), ('wild_swimming', 'outdoors'), ('cycling', 'outdoors'), ('golf', 'outdoors'),
  ('tennis', 'outdoors'),
  ('yoga', 'movement'), ('pilates', 'movement'), ('running', 'movement'), ('strength', 'movement'),
  ('dance', 'movement'), ('climbing', 'movement'),
  ('entrepreneurship', 'mind'), ('philanthropy', 'mind'), ('philosophy', 'mind'), ('history', 'mind'),
  ('science', 'mind'), ('technology', 'mind'), ('economics', 'mind'), ('languages', 'mind'), ('meditation', 'mind'),
  ('interiors', 'home'), ('dogs', 'home'), ('cats', 'home'), ('vinyl', 'home'), ('ceramics', 'home'),
  ('classic_cars', 'home'), ('board_games', 'home')
) as v(slug, category);

insert into app.plans (slug, position, entitlements) values
  ('standard', 0, '{
    "daily_likes": 10, "daily_introductions": 30, "photo_limit": 6, "prompt_limit": 3,
    "advanced_filters": false, "see_incoming_likes": false, "like_notes": false, "translation": false,
    "profile_tones": false, "message_expiry": false, "incognito": false, "private_notes": false,
    "places": false, "priority_support": false
  }'),
  ('premium', 1, '{
    "daily_likes": 100, "daily_introductions": null, "photo_limit": 10, "prompt_limit": 5,
    "advanced_filters": true, "see_incoming_likes": true, "like_notes": true, "translation": true,
    "profile_tones": true, "message_expiry": true, "incognito": false, "private_notes": false,
    "places": false, "priority_support": false
  }'),
  ('elite', 2, '{
    "daily_likes": 100, "daily_introductions": null, "photo_limit": 10, "prompt_limit": 5,
    "advanced_filters": true, "see_incoming_likes": true, "like_notes": true, "translation": true,
    "profile_tones": true, "message_expiry": true, "incognito": true, "private_notes": true,
    "places": true, "priority_support": true
  }');

insert into app.plan_prices (plan_slug, billing_interval, currency, amount_minor) values
  ('premium', 'month', 'GBP', 3999), ('premium', 'year', 'GBP', 38400),
  ('elite', 'month', 'GBP', 7999), ('elite', 'year', 'GBP', 76800),
  ('premium', 'month', 'EUR', 4599), ('premium', 'year', 'EUR', 44100),
  ('elite', 'month', 'EUR', 9199), ('elite', 'year', 'EUR', 88200);

insert into app.retention_policies (key, description, retain_days, least_days, basis) values
  ('abandoned_registrations', 'Registrations never completed', 60, null, 'Storage limitation'),
  ('ended_conversations', 'Conversations after a connection ends, so either person can still report them', 90, null, 'Safety and dispute handling'),
  ('account_activity', 'Sign-ins and security changes shown to the member', 180, null, 'Account security'),
  ('notifications', 'In-app notifications', 90, null, 'Storage limitation'),
  ('unsuccessful_verifications', 'Outcomes of checks that did not succeed. No documents are held', 90, null, 'Fraud prevention'),
  ('closed_reports', 'Closed safety cases and the evidence attached to them', 730, null, 'Online safety duties and legal claims'),
  ('authority_hold', 'Everything about somebody we reported to the authorities, from the day of the report', 366, 366, 'Online Safety Act 2023, section 66, and the reporting regulations (SI 2026/268)'),
  ('authority_reports', 'What we reported to the authorities, and their reference', 1827, 1827, 'The same regulations'),
  ('taken_down', 'Intimate pictures that were taken down, out of everybody’s sight, before the file is deleted', 90, null, 'Appeals, and requests from the police'),
  ('removed_pictures', 'Fingerprints of intimate pictures that were taken down. No picture can be rebuilt from them', 1827, null, 'So that the same picture can’t be uploaded again'),
  ('support_requests', 'Support requests after they are resolved', 730, null, 'Service delivery and legal claims'),
  ('active_days', 'Which days an account was used, for aggregate counts', 400, null, 'Service analytics'),
  ('email_outbox', 'Record of emails sent', 90, null, 'Service delivery'),
  ('audit_log', 'Administrative audit trail', 2190, null, 'Accountability and legal claims'),
  ('payment_records', 'Invoices and payments. Kept for tax even after an account closes', 2557, 2557, 'Tax and accounting law: six years from the end of the financial year, so nearly seven from the payment');

insert into app.role_permissions (role, permission)
select r::app.staff_role, p from (values
  ('owner', array['members.read','members.contact_reveal','members.suspend','verification.read','verification.decide',
    'reports.read','cases.manage','evidence.read','appeals.decide','risk.read','risk.manage','support.read','support.reply',
    'billing.read','billing.refund','pricing.manage','analytics.read','audit.read','staff.manage','retention.manage','system.read']),
  ('safety_lead', array['members.read','members.contact_reveal','members.suspend','verification.read','verification.decide',
    'reports.read','cases.manage','evidence.read','appeals.decide','risk.read','risk.manage','support.read','support.reply','audit.read','analytics.read']),
  ('moderator', array['members.read','verification.read','verification.decide','reports.read','cases.manage','evidence.read','risk.read']),
  ('support', array['members.read','support.read','support.reply','billing.read']),
  ('finance', array['billing.read','billing.refund','pricing.manage','analytics.read']),
  ('analyst', array['analytics.read'])
) as v(r, ps), unnest(ps) as p;
