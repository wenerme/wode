import { posix } from 'node:path';
import type { ServiceCliPaths } from '@wener/common/service/cli';
import { createMemoryCliConfigStore } from 'common/context';
import { FeishuCliDefinition } from '@wener/common/service/feishu/cli';
import { expect, it, vi } from 'vitest';
import { createCli } from '../createCli';

/**
 * Typed `--dry-run` previews never leave this process: no runtime schema read or call, no fetch, no environment
 * or grant read, and no user content in the output (file names, custom keys, cell values, message and document
 * text). Each command gets the sentinel in every user-content input it takes.
 */
const S = 'zq7sentinel';
const files: Record<string, string> = {
	'@cells.csv': `a,${S}\n"${S}, quoted",2\n`,
	'@notes.md': `# ${S}\n\nbody ${S}`,
};
/** A pulled file a push previews from: it is read (only locally), its edited body and links are planned. */
const pulled: Record<string, string> = {
	[`@/work/${S}.md`]: [
		'---',
		`title: ${S}`,
		'feishu_doc_id: doc_1',
		'feishu_doc_revision: "7"',
		'feishu_doc_digest: sha256:0',
		'---',
		'',
		`# ${S}`,
		'',
		`body ${S} and [${S}](${S}-other.md)`,
		'',
	].join('\n'),
};

const commands: Record<string, string> = {
	send: `feishu send --chat oc_1 --text ${S}`,
	webhook: `feishu webhook --text ${S}`,
	'message send': `feishu message send --chat oc_1 --image ./${S}.png`,
	'message forward': 'feishu message forward om_1 --to oc_1',
	'message reply': `feishu message reply om_1 --markdown ${S}`,
	'message edit': `feishu message edit om_1 --text ${S}`,
	'message edit --attachment': `feishu message edit om_1 --markdown ${S} --attachment file_${S}`,
	'message send --video': `feishu message send --chat oc_1 --video ./${S}.mp4 --video-cover ./${S}.png`,
	'message send --audio': `feishu message send --chat oc_1 --audio ./${S}.opus`,
	'message reply --attachment': `feishu message reply om_1 --attachment file_${S}`,
	'message update-card': `feishu message update-card om_1 --content '{"${S}":"${S}"}'`,
	'message delete': 'feishu message delete om_1',
	'message react': 'feishu message react om_1 --emoji SMILE',
	'message unreact': 'feishu message unreact om_1 --reaction r_1',
	'message pin': 'feishu message pin om_1',
	'message unpin': 'feishu message unpin om_1',
	'message urgent': 'feishu message urgent om_1 --user ou_1',
	'file upload': `feishu file upload --type pdf --file ./${S}.pdf`,
	'chat create': `feishu chat create --name ${S} --description ${S}`,
	'chat create --link': `feishu chat create --name ${S} --user ou_${S} --bot cli_${S} --owner ou_${S} --link`,
	'chat link': 'feishu chat link oc_1 --validity year',
	'chat mute': 'feishu chat mute oc_1 --at-all',
	'chat set-moderation': `feishu chat set-moderation oc_1 --setting moderator_list --add ou_${S}`,
	'chat set-nickname': `feishu chat set-nickname oc_1 --nickname ${S}`,
	'chat handle-join-requests': `feishu chat handle-join-requests oc_1 --approve ou_${S}`,
	'chat update': `feishu chat update oc_1 --data '{"${S}_key":"${S}","name":"${S}"}'`,
	'chat add-members': 'feishu chat add-members oc_1 --member ou_1',
	'chat remove-members': 'feishu chat remove-members oc_1 --member ou_1',
	'chat delete': 'feishu chat delete oc_1',
	'chat add-managers': 'feishu chat add-managers oc_1 --manager ou_1',
	'chat remove-managers': 'feishu chat remove-managers oc_1 --manager ou_1',
	'chat update-announcement': 'feishu chat update-announcement oc_1 --markdown @notes.md --mode overwrite',
	'drive upload': `feishu drive upload ./${S}.bin --folder fld_1`,
	'drive upload --large': `feishu drive upload ./${S}-large.bin --folder fld_1`,
	'drive upload --multipart': `feishu drive upload ./${S}.bin --folder fld_1 --multipart`,
	'drive share': 'feishu drive share doc_1 --type docx --member-type email --member-id a@example.com --perm edit',
	'drive unshare': 'feishu drive unshare doc_1 --type docx --member-type openid --member-id ou_1',
	'drive mkdir': `feishu drive mkdir --parent fld_1 --name ${S}`,
	'drive copy': `feishu drive copy doc_1 --type docx --to fld_1 --name ${S}`,
	'drive move': 'feishu drive move doc_1 --type docx --to fld_1',
	'drive delete': 'feishu drive delete doc_1 --type docx',
	'drive media-upload': `feishu drive media-upload ./${S}.png --parent-type docx_image --parent-node doc_1`,
	'drive upload --wiki': `feishu drive upload ./${S}.bin --wiki wikcn_1 --name ${S}.md`,
	'drive upload --replace': `feishu drive upload ./${S}.bin --replace box_1`,
	'drive upload --replace --large': `feishu drive upload ./${S}-large.bin --replace box_1 --name ${S}.bin`,
	'drive media upload': `feishu drive media upload ./${S}.png --parent-type docx_image --parent-node doc_1 --extra '{"drive_route_token":"${S}"}'`,
	'drive media upload --large': `feishu drive media upload ./${S}-large.bin --parent-type ccm_import_open --extra '{"obj_type":"docx","file_extension":"docx"}'`,
	'drive import': `feishu drive import ./${S}.md --type docx --name ${S} --folder fld_1`,
	'drive import --large': `feishu drive import ./${S}-large.docx --type docx --name ${S}`,
	'drive rename': `feishu drive rename box_1 --type file --title ${S}`,
	'drive rename --exact': `feishu drive rename box_1 --type file --title ${S}.md --exact`,
	'drive version revert': 'feishu drive version revert box_1 --version 7001',
	'drive version delete': 'feishu drive version delete box_1 --version 7001',
	'drive markdown patch': `feishu drive markdown patch box_1 --find ${S} --replace ${S}-new`,
	'drive comment create': `feishu drive comment create doc_1 --type docx --block-id blk_1 --text ${S} --mention ou_${S} --link https://example.com/${S}`,
	'drive comment resolve': 'feishu drive comment resolve doc_1 7001 --type docx',
	'drive comment reopen': 'feishu drive comment reopen doc_1 7001 --type docx',
	'drive comment reply create': `feishu drive comment reply create doc_1 7001 --type docx --content '[{"type":"text","text":"${S}"}]'`,
	'drive comment reply update': `feishu drive comment reply update doc_1 7001 7002 --type docx --text ${S}`,
	'drive comment reply delete': 'feishu drive comment reply delete doc_1 7001 7002 --type docx',
	'docs create': `feishu docs create --title ${S} --markdown @notes.md`,
	'docs write': 'feishu docs write doc_1 --markdown @notes.md --mode overwrite --idempotency-key k1',
	'docs push': `feishu docs push ./${S}.md`,
	'sheets write': "feishu sheets write sht_1 'S1!A1' --csv @cells.csv",
	'sheets append': `feishu sheets append sht_1 'S1!A1' --values '[["${S}", 1]]' --insert-data-option INSERT_ROWS`,
	'sheets add-sheet': `feishu sheets add-sheet sht_1 --title ${S}`,
	'sheets create': `feishu sheets create --title ${S} --folder fld_${S}`,
	'sheets sheet copy': `feishu sheets sheet copy sht_${S} s_${S} --title ${S}`,
	'sheets sheet update': `feishu sheets sheet update sht_${S} s_${S} --title ${S} --frozen-rows 1`,
	'sheets sheet delete': `feishu sheets sheet delete sht_${S} s_${S}`,
	'sheets dimension insert': `feishu sheets dimension insert sht_${S} s_${S} --dimension ROWS --start 0 --end 2`,
	'sheets dimension update': `feishu sheets dimension update sht_${S} s_${S} --dimension ROWS --start 1 --end 2 --hidden true --size 40`,
	'sheets dimension move': `feishu sheets dimension move sht_${S} s_${S} --dimension ROWS --start 0 --end 1 --destination 3`,
	'sheets dimension delete': `feishu sheets dimension delete sht_${S} s_${S} --dimension ROWS --start 1 --end 2`,
	'sheets cells replace': `feishu sheets cells replace sht_${S} s_${S} --range s_${S}!A1:B2 --find ${S} --replacement ${S}_new`,
	'sheets cells merge': `feishu sheets cells merge sht_${S} s_${S}!A1:B2 --type MERGE_ALL`,
	'sheets cells unmerge': `feishu sheets cells unmerge sht_${S} s_${S}!A1:B2`,
	'sheets cells clear': `feishu sheets cells clear sht_${S} s_${S}!A1:B2`,
	'sheets import': `feishu sheets import sht_1 --xlsx ./${S}.xlsx --sheet ${S}`,
	'sheets import --overwrite': `feishu sheets import sht_1 --xlsx ./${S}.xlsx --mode overwrite`,
	'base create': `feishu base create --name ${S} --folder fld_${S}`,
	'base copy': `feishu base copy bas_${S} --name ${S} --folder fld_${S} --without-content`,
	'base update': `feishu base update bas_${S} --name ${S} --advanced true`,
	'base table create': `feishu base table create bas_${S} --name ${S} --default-view-name ${S} --fields '[{"field_name":"${S}","type":1}]'`,
	'base table rename': `feishu base table rename bas_${S} tbl_${S} --name ${S}`,
	'base table delete': `feishu base table delete bas_${S} tbl_${S}`,
	'base field create': `feishu base field create bas_${S} tbl_${S} --name ${S} --type 1 --property '{"${S}":"${S}"}'`,
	'base field update': `feishu base field update bas_${S} tbl_${S} fld_${S} --name ${S} --type 1 --description '{"text":"${S}"}'`,
	'base field delete': `feishu base field delete bas_${S} tbl_${S} fld_${S}`,
	'base view create': `feishu base view create bas_${S} tbl_${S} --name ${S} --type kanban`,
	'base view delete': `feishu base view delete bas_${S} tbl_${S} vew_${S}`,
	'base record create': `feishu base record create bas_${S} tbl_${S} --fields '{"${S}":"${S}"}' --idempotency-key k1`,
	'base record update': `feishu base record update bas_${S} tbl_${S} rec_${S} --fields '{"${S}":"${S}"}'`,
	'base record delete': `feishu base record delete bas_${S} tbl_${S} rec_${S}`,
	'base record batch-create': `feishu base record batch-create bas_${S} tbl_${S} --records '[{"fields":{"${S}":"${S}"}}]'`,
	'base record batch-update': `feishu base record batch-update bas_${S} tbl_${S} --records '[{"record_id":"rec_${S}","fields":{"${S}":"${S}"}}]'`,
	'base record batch-delete': `feishu base record batch-delete bas_${S} tbl_${S} --record-id rec_${S}`,
	'task create': `feishu task create --summary ${S} --description @notes.md --due 2026-12-01 --assignee ou_${S} --idempotency-key k1`,
	'task update': `feishu task update 8f0e2c4a-1111-2222-3333-444455556666 --summary ${S} --description ${S} --clear due`,
	'task complete': 'feishu task complete 8f0e2c4a-1111-2222-3333-444455556666',
	'task reopen': 'feishu task reopen 8f0e2c4a-1111-2222-3333-444455556666',
	'task delete': 'feishu task delete 8f0e2c4a-1111-2222-3333-444455556666',
	'task set-ancestor': 'feishu task set-ancestor 8f0e2c4a-1111-2222-3333-444455556666 c1d2e3f4-1111-2222-3333-444455556666',
	'task member add': `feishu task member add 8f0e2c4a-1111-2222-3333-444455556666 --follower ou_${S}`,
	'task member remove': `feishu task member remove 8f0e2c4a-1111-2222-3333-444455556666 --assignee ou_${S}`,
	'task comment create': `feishu task comment create 8f0e2c4a-1111-2222-3333-444455556666 --content @notes.md --reply-to 7001`,
	'task reminder add': 'feishu task reminder add 8f0e2c4a-1111-2222-3333-444455556666 --before 30m',
	'task reminder remove': 'feishu task reminder remove 8f0e2c4a-1111-2222-3333-444455556666 --reminder 7001',
	'tasklist create': `feishu tasklist create --name ${S} --editor ou_${S}`,
	'tasklist delete': 'feishu tasklist delete c1d2e3f4-1111-2222-3333-444455556666',
	'tasklist add-task': 'feishu tasklist add-task c1d2e3f4-1111-2222-3333-444455556666 8f0e2c4a-1111-2222-3333-444455556666 --section s_1',
	'tasklist remove-task': 'feishu tasklist remove-task c1d2e3f4-1111-2222-3333-444455556666 8f0e2c4a-1111-2222-3333-444455556666',
	'tasklist member add': `feishu tasklist member add c1d2e3f4-1111-2222-3333-444455556666 --viewer ou_${S}`,
	'tasklist member remove': `feishu tasklist member remove c1d2e3f4-1111-2222-3333-444455556666 --editor ou_${S}`,
	'calendar event create': `feishu calendar event create primary --summary ${S} --description @notes.md --location ${S} --start 2026-12-15T10:00 --end 2026-12-15T10:20 --timezone Asia/Shanghai --attendee ou_${S} --attendee ${S}@example.com`,
	'calendar event update': `feishu calendar event update primary ev_1_0 --summary ${S} --rrule FREQ=DAILY --remove-attendee ou_${S} --add-attendee oc_${S}`,
	'calendar event delete': 'feishu calendar event delete primary ev_1_0 --notify',
	'calendar event rsvp': 'feishu calendar event rsvp primary ev_1_0 --status accept',
	'calendar attendee add': `feishu calendar attendee add primary ev_1_0 --attendee omm_${S} --optional`,
	'calendar attendee remove': `feishu calendar attendee remove primary ev_1_0 --attendee-id user_${S}`,
	'wiki space create': `feishu --as user wiki space create --name ${S} --description ${S}`,
	'wiki space delete': 'feishu wiki space delete 7034502641455497244',
	'wiki member add': `feishu wiki member add 7034502641455497244 --member-type email --member-id ${S}@example.com --role member --no-notify`,
	'wiki member remove': `feishu wiki member remove 7034502641455497244 --member-type openid --member-id ou_${S} --role admin`,
	'wiki node create': `feishu wiki node create --parent wikcnParent --title ${S} --obj-type sheet`,
	'wiki node create --space': `feishu --as user wiki node create --space my_library --title ${S}`,
	'wiki node copy': `feishu wiki node copy wikcnNode --space 7034502641455497244 --to-parent wikcnParent --title ${S}`,
	'wiki node move': 'feishu wiki node move https://acme.feishu.cn/docx/doxcnDoc --to-space 7034502641455497244',
	'wiki node rename': `feishu wiki node rename wikcnNode --title ${S}`,
	'wiki node delete': 'feishu wiki node delete wikcnNode --keep-children',
	'wiki move-docs': 'feishu wiki move-docs https://acme.feishu.cn/docx/doxcnDoc --space 7034502641455497244 --wait',
	'wiki node move-to-drive': 'feishu wiki node move-to-drive wikcnNode --folder fldcnFolder',
	'okr objective create': `feishu okr objective create 7342342398472398471 --content ${S} --notes ${S} --weight 0.5`,
	'okr objective update': `feishu okr objective update 7342342398472398473 --content ${S} --score 0.8`,
	'okr objective delete': 'feishu okr objective delete 7342342398472398473',
	'okr objective reorder': 'feishu okr objective reorder 7342342398472398471 --objective-id 7342342398472398473',
	'okr objective weight': `feishu okr objective weight 7342342398472398471 --weights '[{"objective_id":"7342342398472398473","weight":0.5,"note":"${S}"}]'`,
	'okr kr create': `feishu okr kr create 7342342398472398473 --content ${S} --score 0.5`,
	'okr kr update': `feishu okr kr update 7342342398472398474 --content ${S} --score 0.9`,
	'okr kr delete': 'feishu okr kr delete 7342342398472398474',
	'okr kr reorder': 'feishu okr kr reorder 7342342398472398473 --kr-id 7342342398472398474',
	'okr kr weight': `feishu okr kr weight 7342342398472398473 --weights '[{"key_result_id":"7342342398472398474","weight":1,"note":"${S}"}]'`,
	'okr alignment create': 'feishu okr alignment create 7342342398472398473 --to 7342342398472398499',
	'okr alignment delete': 'feishu okr alignment delete 7342342398472398475',
	'okr indicator update': `feishu okr indicator update 7342342398472398476 --current-value 75 --unit '{"${S}":"${S}"}'`,
	'okr progress create': `feishu okr progress create --target-type objective --target-id 7342342398472398473 --content ${S} --source-title ${S} --percent 50 --status normal`,
	'okr progress update': `feishu okr progress update 7342342398472398477 --content ${S} --percent 80`,
	'okr progress delete': 'feishu okr progress delete 7342342398472398477',
	'okr comment create': `feishu --as user okr comment create --target-type cycle --target-id 7342342398472398471 --content ${S} --selected-text ${S}`,
	'okr comment update': `feishu --as user okr comment update 7342342398472398478 --content ${S}`,
	'okr comment solve': 'feishu --as user okr comment solve 7342342398472398478',
	'okr comment reopen': 'feishu --as user okr comment reopen 7342342398472398478',
	'okr comment delete': 'feishu --as user okr comment delete 7342342398472398478',
	'approval definition search': `feishu --as user approval definition search --keyword ${S}`,
	'approval instance create': `feishu --as user approval instance create --approval-code 7C468A54-8745-2245-9675-08B7C63E7A85 --form '[{"id":"w1","value":"${S}"}]'`,
	'approval instance cancel': 'feishu --as user approval instance cancel 81D31358-93AF-92D6-7425-01A5D67C4E71',
	'approval instance cc': `feishu --as user approval instance cc 81D31358-93AF-92D6-7425-01A5D67C4E71 --user ou_${S} --comment ${S}`,
	'approval task approve': `feishu --as user approval task approve 81D31358-93AF-92D6-7425-01A5D67C4E71 12345 --comment ${S} --form '[{"id":"w1","value":"${S}"}]'`,
	'approval task reject': `feishu --as user approval task reject 81D31358-93AF-92D6-7425-01A5D67C4E71 12345 --comment ${S}`,
	'approval task transfer': `feishu --as user approval task transfer 81D31358-93AF-92D6-7425-01A5D67C4E71 12345 --to ou_${S} --comment ${S}`,
	'approval task remind': `feishu --as user approval task remind 81D31358-93AF-92D6-7425-01A5D67C4E71 --task-id 12345 --comment ${S}`,
	'approval task add-sign': `feishu --as user approval task add-sign 81D31358-93AF-92D6-7425-01A5D67C4E71 12345 --user ou_${S} --type 1 --comment ${S}`,
	'approval task rollback': `feishu --as user approval task rollback 81D31358-93AF-92D6-7425-01A5D67C4E71 12345 --node-id node_${S} --comment ${S}`,
	'attendance task query': `feishu attendance task query --employee-type employee_id --user emp_${S} --from 20261101 --to 20261128`,
	'slides create': `feishu slides create --presentation '{"title":"${S}"}'`,
	'slides slide create': `feishu slides slide create pres_1 --slide '{"content":"${S}"}'`,
	'slides slide replace': `feishu slides slide replace pres_1 --slide-id s_1 --parts '[{"content":"${S}"}]' --comment ${S}`,
	'slides slide delete': 'feishu slides slide delete pres_1 --slide-id s_1',
	'slides history revert': 'feishu slides history revert pres_1 --version v_1',
	'slides image render': `feishu slides image render --content '<slide>${S}</slide>'`,
	'whiteboard node create': `feishu whiteboard node create wb_1 --nodes '[{"id":"${S}"}]' --overwrite`,
	'whiteboard node create-diagram': `feishu whiteboard node create-diagram wb_1 --syntax mermaid --source 'graph TD; A-->${S}'`,
	'mindnotes node create': `feishu mindnotes node create mn_1 --nodes '[{"text":"${S}"}]'`,
	'minutes upload': `feishu --as user minutes upload --file-token boxcn_${S}`,
	'minutes update': `feishu --as user minutes update obcn123 --topic ${S}`,
	'minutes apply-permission': 'feishu minutes apply-permission obcn123 --perm view',
	'minutes summary': `feishu --as user minutes summary obcn123 --summary ${S}`,
	'minutes todo': `feishu --as user minutes todo obcn123 --items '[{"operation":"create","content":"${S}"}]'`,
	'minutes speaker-replace': `feishu --as user minutes speaker-replace obcn123 --from-speaker-id sp_${S} --to-user ou_${S}`,
	'minutes word-replace': `feishu --as user minutes word-replace obcn123 --words '[{"source_word":"${S}","target_word":"ok"}]'`,
	'vc meeting join': `feishu vc meeting join --meeting-no 123456789 --password ${S}`,
	'vc meeting invite': `feishu vc meeting invite 6911188411932033028 --invitees '[{"id":"ou_${S}","user_type":1}]'`,
	'vc meeting leave': 'feishu vc meeting leave 6911188411932033028',
	'vc meeting end': 'feishu vc meeting end 6911188411932033028',
	'vc meeting send-message': `feishu vc meeting send-message 6911188411932033028 --type text --content ${S}`,
	'vc meeting countdown': 'feishu vc meeting countdown 6911188411932033028 --action start --duration 60',
	'vc reserve create': `feishu vc reserve create --end-time 1798732800 --settings '{"topic":"${S}"}'`,
	'vc reserve update': `feishu vc reserve update 6911188411932033028 --settings '{"topic":"${S}"}'`,
	'vc reserve delete': 'feishu vc reserve delete 6911188411932033028',
	'mail folder create': `feishu --as user mail folder create --name ${S}`,
	'mail folder update': `feishu --as user mail folder update fld_1 --name ${S}`,
	'mail folder delete': 'feishu --as user mail folder delete fld_1',
	'mail label create': `feishu --as user mail label create --name ${S} --color blue`,
	'mail label update': `feishu --as user mail label update lbl_1 --name ${S}`,
	'mail label delete': 'feishu --as user mail label delete lbl_1',
	'mail message batch-get': 'feishu --as user mail message batch-get --id msg_1',
	'mail message search': `feishu --as user mail message search ${S} --from ${S}@example.com`,
	'mail message modify': 'feishu --as user mail message modify --id msg_1 --read --folder ARCHIVE',
	'mail message trash': 'feishu --as user mail message trash --id msg_1',
	'mail message cancel-scheduled': 'feishu --as user mail message cancel-scheduled msg_1',
	'mail thread modify': 'feishu --as user mail thread modify --id th_1 --unread --folder INBOX',
	'mail thread trash': 'feishu --as user mail thread trash --id th_1',
	'mail rule create': `feishu --as user mail rule create --name ${S} --condition '{"match_type":1,"items":[{"type":1,"operator":1,"input":"${S}@example.com"}]}' --action '{"items":[{"type":1}]}'`,
	'mail rule update': `feishu --as user mail rule update r_1 --name ${S} --condition '{"match_type":1,"items":[{"type":1,"operator":1,"input":"${S}@example.com"}]}' --action '{"items":[{"type":1}]}'`,
	'mail rule delete': 'feishu --as user mail rule delete r_1',
	'mail draft create': 'feishu --as user mail draft create --eml-file ./secret.eml',
	'mail draft update': 'feishu --as user mail draft update d_1 --raw Q29udGVudC1UeXBlOiB0ZXh0L3BsYWluCg==',
	'mail draft delete': 'feishu --as user mail draft delete d_1',
	'mail draft send': 'feishu --as user mail draft send d_1 --send-time 1798732800',
	'mail send': `feishu --as user mail send --to ${S}@example.com --subject ${S} --body ${S} --attach ./${S}.pdf`,
	'mail send --send': `feishu --as user mail send --to ${S}@example.com --subject ${S} --body ${S} --attach ./${S}.pdf --send`,
	'api request': `feishu api request POST im/v1/pins --query ${S}_q=${S} --data '{"${S}_key":"${S}"}'`,
	'api call': `feishu api call im.pins.create --data '{"message_id":"om_${S}"}'`,
};

function setup(options: { local?: boolean; domain?: 'feishu' | 'lark' } = {}) {
	const runtime = { getSchema: vi.fn(async () => ({ tools: {} })), call: vi.fn(async () => ({})) };
	// Without an injected runtime the host would build a local one and ask extensions for provider ports.
	const providerPorts = vi.fn(() => {
		throw new Error('provider ports requested for a local preview');
	});
	const fetch = vi.fn(async () => Response.json({ code: 0 }));
	const getEnv = vi.fn(() => undefined);
	const readText = vi.fn(async (value: string) => files[value] ?? value);
	const readBytes = vi.fn(async () => new TextEncoder().encode(`bytes ${S}`));
	// A Drive upload preview measures its file (a "large" one over 20 MiB goes in parts) and reads none of it.
	const openBytes = vi.fn(async (value: string) => {
		const text = pulled[value];
		if (text !== undefined) {
			const data = new TextEncoder().encode(text);
			return {
				size: data.byteLength,
				read: vi.fn(async (offset: number, length: number) => data.subarray(offset, offset + length)),
				stat: vi.fn(async () => ({ size: data.byteLength })),
				close: vi.fn(async () => undefined),
			};
		}
		return {
			size: value.includes('large') ? 64 * 1024 * 1024 : 4,
			read: vi.fn(async (): Promise<Uint8Array> => {
				throw new Error('a preview must not read file content');
			}),
			stat: vi.fn(async () => ({ size: 0 })),
			close: vi.fn(async () => undefined),
		};
	});
	// A push plans from a local file: its path and its baseline write port (never used by a preview).
	const paths: ServiceCliPaths = {
		resolve: (path) => posix.resolve('/work', path),
		join: (folder, name) => posix.join(folder, name),
		dirname: (path) => posix.dirname(path),
		relative: (from, to) => posix.relative(from, to),
		directory: async (path) => posix.resolve('/work', path),
		file: async (path) => posix.resolve('/work', path),
	};
	const writeBytes = vi.fn(async () => {
		throw new Error('a preview must not write files');
	});
	// An import previews from the workbook it reads locally: a sheet named, and holding, the sentinel.
	const xlsx = {
		read: vi.fn(async () => ({ names: [S], sheets: [{ name: S, rows: [[S, 1], [`${S} 2`]], formulas: 1, merges: 0 }] })),
		write: vi.fn(async (): Promise<Uint8Array> => {
			throw new Error('a preview must not build workbooks');
		}),
	};
	const cli = createCli({
		config: createMemoryCliConfigStore({
			services: [
				{
					name: 'chat',
					type: 'feishu',
					readOnly: true,
					options: { ...(options.domain ? { domain: options.domain } : {}), appId: '${env.FEISHU_APP_ID}', appSecret: '${env.FEISHU_APP_SECRET}', webhookUrl: '${env.FEISHU_HOOK}' },
				},
			],
		}),
		...(options.local ? { hostExtensions: [{ name: 'ports-probe', providerPorts }] } : { runtime }),
		fetch: fetch as unknown as typeof globalThis.fetch,
		getEnv,
		readText,
		readBytes,
		openBytes,
		paths,
		writeBytes,
		writePolicies: ['replace'],
		xlsx,
	});
	const stdout: string[] = [];
	const io = { signal: new AbortController().signal, stdout: (text: string) => stdout.push(text) };
	return { cli, runtime, providerPorts, fetch, getEnv, stdout, io };
}

it('covers every previewable Feishu command', () => {
	const previewable = FeishuCliDefinition.commands
		.filter((entry) => entry.supportsDryRun)
		.map((entry) => [entry.group, entry.name].filter(Boolean).join(' '));
	expect([...new Set(Object.keys(commands).map((name) => name.replace(/ --.*$/u, '')))].sort()).toEqual(previewable.sort());
	expect(
		FeishuCliDefinition.commands.filter((entry) => entry.supportsDryRun && !entry.localOptions?.includes('dry-run')),
	).toEqual([]);
});

it.each(['feishu', 'lark'] as const)('previews only absolute API URLs for the selected %s brand', async (domain) => {
	const { cli, io, stdout, fetch, getEnv, providerPorts } = setup({ local: true, domain });
	const preview = (host: string) => cli.executeLine(`feishu api request POST https://${host}/open-apis/im/v1/pins --dry-run --json`, io);
	const feishu = 'open.feishu.cn', lark = 'open.larksuite.com';
	await preview(domain === 'lark' ? lark : feishu);
	expect(JSON.parse(stdout.join(''))).toMatchObject({ dryRun: true });
	await expect(preview(domain === 'lark' ? feishu : lark)).rejects.toThrow();
	expect(providerPorts).not.toHaveBeenCalled();
	expect(getEnv).not.toHaveBeenCalled();
	expect(fetch).not.toHaveBeenCalled();
});

it.each(Object.entries(commands))('%s previews in this process without user content', async (_name, line) => {
	const { cli, runtime, fetch, getEnv, stdout, io } = setup();
	await cli.executeLine(`${line} --dry-run --json`, io);
	const output = stdout.join('');
	expect(JSON.parse(output)).toMatchObject({ dryRun: true });
	expect(output).not.toContain(S);
	expect(runtime.getSchema).not.toHaveBeenCalled();
	expect(runtime.call).not.toHaveBeenCalled();
	expect(fetch).not.toHaveBeenCalled();
	expect(getEnv).not.toHaveBeenCalled();
});

it('validates a preview exactly as the write: a 256-character sheet title is refused', async () => {
	const { cli, runtime, io } = setup();
	await expect(cli.executeLine(`feishu sheets add-sheet sht_1 --title ${'t'.repeat(256)} --dry-run`, io)).rejects.toThrow(
		'Invalid title',
	);
	await cli.executeLine(`feishu sheets add-sheet sht_1 --title ${'t'.repeat(255)} --dry-run --json`, io);
	await expect(cli.executeLine("feishu api call im.pins.create --data '{\"message_id\":1}' --dry-run", io)).rejects.toThrow();
	expect(runtime.getSchema).not.toHaveBeenCalled();
});

it('keeps the identity check for a local preview', async () => {
	const { cli, runtime, io } = setup();
	await expect(cli.executeLine(`feishu --as user message edit om_1 --text ${S} --dry-run`, io)).rejects.toThrow(
		'identity is not supported',
	);
	await expect(cli.executeLine(`feishu --as user chat create --name ${S} --dry-run`, io)).rejects.toThrow(
		'identity is not supported',
	);
	expect(runtime.getSchema).not.toHaveBeenCalled();
});

it.each(['feishu message delete om_1', `feishu sheets add-sheet sht_1 --title ${S}`, 'feishu api call im.messages.delete --path message_id=om_1'])(
	'previews %s before any runtime or provider ports exist',
	async (line) => {
		const { cli, providerPorts, fetch, getEnv, stdout, io } = setup({ local: true });
		await cli.executeLine(`${line} --dry-run --json`, io);
		expect(JSON.parse(stdout.join(''))).toMatchObject({ dryRun: true });
		expect(providerPorts).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
		// A real call on the same host does build the runtime, so the probe is live.
		await expect(cli.executeLine('feishu chat get oc_1', io)).rejects.toThrow();
		expect(providerPorts).toHaveBeenCalled();
	},
);
