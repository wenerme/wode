// Generated from larksuite/cli internal/registry/catalog @ b2b43630c560b00b5634e5614826801a94e1ae40 (MIT License, Copyright (c) 2026 Lark Technologies Pte. Ltd.). Do not edit.
// Regenerate: FEISHU_OPENAPI_CATALOG=<internal/registry/catalog> FEISHU_OPENAPI_COMMIT=<sha> node --import tsx packages/wener-client/scripts/generate-feishu-openapi.ts
import { z } from 'zod';
import type { FeishuApiSchemas } from '../types';

export const FeishuApiMail = {
	'mail.multi_entity.search': {
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			query: z.string().describe('Search keywords'),
			size: z.number().int().describe('Number of data bars obtained, Default 20, support 1-20').optional(),
		}),
		response: z.looseObject({
			items: z.array(z.looseObject({
				chat_id: z.string().describe('Group Chat or Session ID').optional(),
				department: z.string().describe('Department information').optional(),
				display_name: z.string().describe('Remark name').optional(),
				email: z.string().describe('email address').optional(),
				id: z.string().describe('unique identifier ID').optional(),
				member_count: z.number().int().describe('number of group members').optional(),
				name: z.string().describe('name').optional(),
				tag: z.string().describe('label').optional(),
				type: z.string().describe('Identifies what the current entity is (e.g').optional(),
				user_id: z.string().describe('user ID').optional(),
			})).describe('Entity details returned').optional(),
			notice: z.string().describe('Search for supplementary prompt information, returning additional instructions for this search, such as: query was trun…').optional(),
		}),
	},
	'mail.user_mailbox.drafts.cancel_scheduled_send': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('ID of the mail whose scheduled send has been set'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
	},
	'mail.user_mailbox.drafts.create': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User mailbox email address, used as the user mailbox identity'),
		}),
		body: z.looseObject({
			raw: z.string().describe('Base64url-encoded full RFC 5822 (EML) message content, including all headers (Subject, From, To, Cc, Bcc, etc.) and mes…').optional(),
		}),
		response: z.looseObject({
			draft: z.looseObject({
				id: z.string().describe('Draft ID').optional(),
				message: z.looseObject({
					attachments: z.array(z.unknown()).describe('email attachment list').optional(),
					bcc: z.array(z.unknown()).describe('密送').optional(),
					body_calendar: z.string().describe('日历邀请内容(base64url)').optional(),
					body_html: z.string().describe('Body (base64url)').optional(),
					body_plain_text: z.string().describe('Body plain text (base64url)').optional(),
					body_preview: z.string().describe('The first 100 characters of the plain text content of the email body, based on base64url encoding, are used to quickly…').optional(),
					cc: z.array(z.unknown()).describe('CC').optional(),
					folder_id: z.string().describe('Folder ID').optional(),
					head_from: z.record(z.string(), z.unknown()).describe('Sender').optional(),
					in_reply_to: z.string().describe('In-Reply-To email header').optional(),
					internal_date: z.string().describe('Create/receive/send time (milliseconds)').optional(),
					label_ids: z.array(z.unknown()).describe('Label ID').optional(),
					message_id: z.string().describe('email id').optional(),
					message_state: z.number().int().describe('Email Status, 1 (Received) 2 (Sent) 3 (Draft)').optional(),
					priority_type: z.string().describe('message priority').optional(),
					raw: z.string().describe('MIME mail data, based on base64url encoding').optional(),
					references: z.string().describe('References to headers').optional(),
					reply_to: z.string().describe('Reply-To email header').optional(),
					security_level: z.record(z.string(), z.unknown()).describe('Safety information').optional(),
					smtp_message_id: z.string().describe('RFC protocol id').optional(),
					subject: z.string().describe('theme').optional(),
					thread_id: z.string().describe('session id').optional(),
					to: z.array(z.unknown()).describe('Recipient').optional(),
				}).describe('draft content').optional(),
			}).describe('draft content').optional(),
			reference: z.string().describe('草稿预览链接').optional(),
		}),
	},
	'mail.user_mailbox.drafts.delete': {
		pathParams: z.strictObject({
			draft_id: z.union([z.string(), z.number().transform(String)]).describe('Draft ID, which can be obtained through the list draft list interface'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
	},
	'mail.user_mailbox.drafts.get': {
		pathParams: z.strictObject({
			draft_id: z.union([z.string(), z.number().transform(String)]).describe('Draft ID'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User mailbox email address, used as the user mailbox identity'),
		}),
		query: z.looseObject({
			format: z.enum(['metadata', 'raw', 'full']).describe('The draft content style to be obtained, the value is: metadata/full (default)/raw').optional(),
		}),
		response: z.looseObject({
			draft: z.looseObject({
				id: z.string().describe('Draft ID').optional(),
				message: z.looseObject({
					attachments: z.array(z.unknown()).describe('email attachment list').optional(),
					bcc: z.array(z.unknown()).describe('BCC').optional(),
					body_calendar: z.string().describe('日历邀请内容(base64url)').optional(),
					body_html: z.string().describe('Body (base64url)').optional(),
					body_plain_text: z.string().describe('Body plain text (base64url)').optional(),
					body_preview: z.string().describe('The first 100 characters of the plain text content of the email body, based on base64url encoding, are used to quickly…').optional(),
					cc: z.array(z.unknown()).describe('CC').optional(),
					folder_id: z.string().describe('Folder ID').optional(),
					head_from: z.record(z.string(), z.unknown()).describe('Sender').optional(),
					in_reply_to: z.string().describe('In-Reply-To email header').optional(),
					internal_date: z.string().describe('Create/receive/send time (milliseconds)').optional(),
					label_ids: z.array(z.unknown()).describe('Label ID').optional(),
					message_id: z.string().describe('email id').optional(),
					message_state: z.number().int().describe('Email Status, 1 (Received) 2 (Sent) 3 (Draft)').optional(),
					priority_type: z.string().describe('message priority').optional(),
					references: z.string().describe('References to headers').optional(),
					reply_to: z.string().describe('Reply-To email header').optional(),
					security_level: z.record(z.string(), z.unknown()).describe('Safety information').optional(),
					smtp_message_id: z.string().describe('RFC protocol id').optional(),
					subject: z.string().describe('Subject').optional(),
					thread_id: z.string().describe('Thread id').optional(),
					to: z.array(z.unknown()).describe('Recipient').optional(),
				}).describe('draft content').optional(),
			}).describe('draft content').optional(),
		}),
	},
	'mail.user_mailbox.drafts.list': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('paging size').optional(),
			page_token: z.string().describe('Page identifier').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('是否还有更多项').optional(),
			items: z.array(z.looseObject({
				id: z.string().describe('Draft ID').optional(),
			})).describe('draft list').optional(),
			page_token: z.string().describe('分页标记，当 has_more 为 true 时，会同时返回新的 page_token，否则不返回 page_token').optional(),
		}),
	},
	'mail.user_mailbox.drafts.send': {
		pathParams: z.strictObject({
			draft_id: z.union([z.string(), z.number().transform(String)]).describe('Draft ID, which can be obtained through the Create Draft, Update Draft, or List Draft List interfaces'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		body: z.looseObject({
			send_time: z.string().describe('定时发送的 Unix 时间戳（秒）').optional(),
		}),
		response: z.looseObject({
			automation_send_disable: z.looseObject({
				reason: z.string().describe('自动化发信被禁用的原因说明').optional(),
				reference: z.string().describe('用户可参考reference内容解决').optional(),
			}).describe('当用户禁用自动化发信时返回此字段').optional(),
			message_id: z.string().describe('Sent message ID generated after sending').optional(),
			recall_status: z.string().describe('Returned only when the message can be recalled').optional(),
			thread_id: z.string().describe('Message Thread ID').optional(),
		}),
	},
	'mail.user_mailbox.drafts.update': {
		pathParams: z.strictObject({
			draft_id: z.union([z.string(), z.number().transform(String)]).describe('Draft ID, which can be obtained by creating a draft or listing a draft interface'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		body: z.looseObject({
			raw: z.string().describe('Base64url-encoded full RFC 5822 (EML) email content, which replaces the original draft content as a whole'),
		}),
		response: z.looseObject({
			draft: z.looseObject({
				id: z.string().describe('Draft ID').optional(),
				message: z.looseObject({
					attachments: z.array(z.unknown()).describe('email attachment list').optional(),
					bcc: z.array(z.unknown()).describe('密送').optional(),
					body_calendar: z.string().describe('日历邀请内容(base64url)').optional(),
					body_html: z.string().describe('Body (base64url)').optional(),
					body_plain_text: z.string().describe('Body plain text (base64url)').optional(),
					body_preview: z.string().describe('The first 100 characters of the plain text content of the email body, based on base64url encoding, are used to quickly…').optional(),
					cc: z.array(z.unknown()).describe('CC').optional(),
					folder_id: z.string().describe('Folder ID').optional(),
					head_from: z.record(z.string(), z.unknown()).describe('Sender').optional(),
					in_reply_to: z.string().describe('In-Reply-To email header').optional(),
					internal_date: z.string().describe('Create/receive/send time (milliseconds)').optional(),
					label_ids: z.array(z.unknown()).describe('Label ID').optional(),
					message_id: z.string().describe('email id').optional(),
					message_state: z.number().int().describe('Email Status, 1 (Received) 2 (Sent) 3 (Draft)').optional(),
					priority_type: z.string().describe('message priority').optional(),
					raw: z.string().describe('MIME mail data, based on base64url encoding').optional(),
					references: z.string().describe('References to headers').optional(),
					reply_to: z.string().describe('Reply-To email header').optional(),
					security_level: z.record(z.string(), z.unknown()).describe('Safety information').optional(),
					smtp_message_id: z.string().describe('RFC protocol id').optional(),
					subject: z.string().describe('Subject').optional(),
					thread_id: z.string().describe('session id').optional(),
					to: z.array(z.unknown()).describe('Recipient').optional(),
				}).describe('draft content').optional(),
			}).describe('Updated draft content').optional(),
			reference: z.string().describe('草稿预览链接').optional(),
		}),
	},
	'mail.user_mailbox.event.subscribe': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User mailbox email address, used as the user mailbox identity'),
		}),
		body: z.looseObject({
			event_type: z.literal(1).describe('Event type'),
		}),
	},
	'mail.user_mailbox.event.subscription': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address, use me when using user_access_token'),
		}),
		response: z.looseObject({
			event_types: z.array(z.unknown()).describe('List of subscribed events').optional(),
		}),
	},
	'mail.user_mailbox.event.unsubscribe': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User mailbox email address, used as the user mailbox identity'),
		}),
		body: z.looseObject({
			event_type: z.literal(1).describe('Event type'),
		}),
	},
	'mail.user_mailbox.folders.create': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		body: z.looseObject({
			name: z.string().describe('文件夹名称'),
			parent_folder_id: z.string().describe('父文件夹 id，该值为 0 表示根文件夹，id 获取方式见 列出邮箱文件夹'),
		}),
		response: z.looseObject({
			folder: z.looseObject({
				folder_type: z.number().int().describe('Folder type').optional(),
				id: z.string().describe('folder id').optional(),
				name: z.string().describe('文件夹名称').optional(),
				parent_folder_id: z.string().describe('父文件夹 id，该值为 0 表示根文件夹，id 获取方式见 列出邮箱文件夹').optional(),
				unread_message_count: z.number().int().describe('number of unread messages').optional(),
				unread_thread_count: z.number().int().describe('number of unread sessions').optional(),
			}).describe('Folder entity').optional(),
		}),
	},
	'mail.user_mailbox.folders.delete': {
		pathParams: z.strictObject({
			folder_id: z.union([z.string(), z.number().transform(String)]).describe('Folder ID'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
	},
	'mail.user_mailbox.folders.get': {
		pathParams: z.strictObject({
			folder_id: z.union([z.string(), z.number().transform(String)]).describe('The unique identity of the mail folder'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		response: z.looseObject({
			folder: z.looseObject({
				folder_type: z.number().int().describe('Folder type').optional(),
				id: z.string().describe('folder id').optional(),
				name: z.string().describe('文件夹名称').optional(),
				parent_folder_id: z.string().describe('父文件夹 id，该值为 0 表示根文件夹，id 获取方式见 列出邮箱文件夹').optional(),
				unread_message_count: z.number().int().describe('number of unread messages').optional(),
				unread_thread_count: z.number().int().describe('number of unread sessions').optional(),
			}).describe('Complete information about the mail folder, including folder ID, name, attribution level, type, and unread statistics').optional(),
		}),
	},
	'mail.user_mailbox.folders.list': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		query: z.looseObject({
			folder_type: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().pipe(z.union([z.literal(1), z.literal(2)]))).describe('Folder type').optional(),
		}),
		response: z.looseObject({
			items: z.array(z.looseObject({
				folder_type: z.number().int().describe('Folder type').optional(),
				id: z.string().describe('folder id').optional(),
				name: z.string().describe('文件夹名称').optional(),
				parent_folder_id: z.string().describe('父文件夹 id，该值为 0 表示根文件夹，id 获取方式见 列出邮箱文件夹').optional(),
				unread_message_count: z.number().int().describe('number of unread messages').optional(),
				unread_thread_count: z.number().int().describe('number of unread sessions').optional(),
			})).describe('Folder list').optional(),
		}),
	},
	'mail.user_mailbox.folders.patch': {
		pathParams: z.strictObject({
			folder_id: z.union([z.string(), z.number().transform(String)]).describe('Folder ID'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		body: z.looseObject({
			name: z.string().describe('Name').optional(),
			parent_folder_id: z.string().describe('父文件夹 id，该值为 0 表示根文件夹，id 获取方式见 列出邮箱文件夹').optional(),
		}),
	},
	'mail.user_mailbox.labels.create': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		body: z.looseObject({
			label: z.looseObject({
				background_color: z.string().describe('Label background color, supports the following color values: blue, indigo, purple, violet, carmine, red, orange, yellow…').optional(),
				name: z.string().describe('Label name, must be filled in'),
			}).describe('Mail label'),
		}),
		response: z.looseObject({
			label: z.looseObject({
				background_color: z.string().describe('Label background color, optional').optional(),
				id: z.string().describe('标签ID').optional(),
				messages_unread: z.number().int().describe('The number of unread messages with this label').optional(),
				name: z.string().describe('Label name, optional').optional(),
			}).describe('label').optional(),
		}),
	},
	'mail.user_mailbox.labels.delete': {
		pathParams: z.strictObject({
			label_id: z.union([z.string(), z.number().transform(String)]).describe('Label ID, the label ID returned after successfully creating the label, or can be obtained through interfaces such as li…'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
	},
	'mail.user_mailbox.labels.get': {
		pathParams: z.strictObject({
			label_id: z.union([z.string(), z.number().transform(String)]).describe('Label ID, the label ID returned after successfully creating the label, or can be obtained through interfaces such as li…'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		response: z.looseObject({
			label: z.looseObject({
				background_color: z.string().describe('Label background color, optional').optional(),
				id: z.string().describe('标签ID').optional(),
				messages_unread: z.number().int().describe('The number of unread messages with this label').optional(),
				name: z.string().describe('Label name, optional').optional(),
			}).describe('label').optional(),
		}),
	},
	'mail.user_mailbox.labels.list': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		response: z.looseObject({
			items: z.array(z.looseObject({
				background_color: z.string().describe('Label background color, optional').optional(),
				id: z.string().describe('标签ID').optional(),
				messages_unread: z.number().int().describe('The number of unread messages with this label').optional(),
				name: z.string().describe('Label name, optional').optional(),
			})).describe('label list').optional(),
		}),
	},
	'mail.user_mailbox.labels.patch': {
		pathParams: z.strictObject({
			label_id: z.union([z.string(), z.number().transform(String)]).describe('Label ID, the label ID returned after successfully creating the label, or can be obtained through interfaces such as li…'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		body: z.looseObject({
			label: z.looseObject({
				background_color: z.string().describe('Label background color, optional').optional(),
				name: z.string().describe('Label name, optional').optional(),
			}).describe('邮件标签，必须填写名字或颜色中的至少一个字段'),
		}),
		response: z.looseObject({
			label: z.looseObject({
				background_color: z.string().describe('Label background color, optional').optional(),
				id: z.string().describe('标签ID').optional(),
				messages_unread: z.number().int().describe('The number of unread messages with this label').optional(),
				name: z.string().describe('Label name, optional').optional(),
			}).describe('label').optional(),
		}),
	},
	'mail.user_mailbox.mail_contacts.create': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('用户邮箱地址，作为用户邮箱身份标识，最大长度 255 字符'),
		}),
		body: z.looseObject({
			company: z.string().describe('Email Contact\'s Company').optional(),
			mail_address: z.string().describe('Email Contact\'s Mail Address').optional(),
			name: z.string().describe('Email Contact\'s Name'),
			phone: z.string().describe('Email Contact\'s Phone Number').optional(),
			position: z.string().describe('Email Contact\'s Position').optional(),
			remark: z.string().describe('Email Contact\'s Remark').optional(),
			tag: z.string().describe('Email Contact\'s Tag').optional(),
		}),
		response: z.looseObject({
			mail_contact: z.looseObject({
				avatar: z.string().describe('Email Contact\'s Avatar').optional(),
				company: z.string().describe('Email Contact\'s Company').optional(),
				id: z.string().describe('Email Contact\'s ID').optional(),
				mail_address: z.string().describe('Email Contact\'s Mail Address').optional(),
				name: z.string().describe('Email Contact\'s Name').optional(),
				phone: z.string().describe('Email Contact\'s Phone Number').optional(),
				position: z.string().describe('Email Contact\'s Position').optional(),
				remark: z.string().describe('Email Contact\'s Remark').optional(),
				tag: z.string().describe('Email Contact\'s Tag').optional(),
			}).describe('Email Contact Entity').optional(),
		}),
	},
	'mail.user_mailbox.mail_contacts.delete': {
		pathParams: z.strictObject({
			mail_contact_id: z.union([z.string(), z.number().transform(String)]).describe('Email Contact\'s ID'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address or enter "me" to represent the current user making the API call'),
		}),
	},
	'mail.user_mailbox.mail_contacts.list': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address, or enter me to represent the current calling interface user'),
		}),
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('paging size'),
			page_token: z.string().describe('Page identifier').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('Whether there are more items').optional(),
			hint: z.string().describe('提示信息').optional(),
			items: z.array(z.looseObject({
				avatar: z.string().describe('Email Contact\'s Avatar').optional(),
				company: z.string().describe('Email Contact\'s Company').optional(),
				id: z.string().describe('Email Contact\'s ID').optional(),
				mail_address: z.string().describe('Email Contact\'s Mail Address').optional(),
				name: z.string().describe('Email Contact\'s Name').optional(),
				phone: z.string().describe('Email Contact\'s Phone Number').optional(),
				position: z.string().describe('Email Contact\'s Position').optional(),
				remark: z.string().describe('Email Contact\'s Remark').optional(),
				tag: z.string().describe('Email Contact\'s Tag').optional(),
			})).describe('Mail contact list').optional(),
			page_token: z.string().describe('分页标记，当 has_more 为 true 时，会同时返回新的 page_token，否则不返回 page_token').optional(),
		}),
	},
	'mail.user_mailbox.mail_contacts.patch': {
		pathParams: z.strictObject({
			mail_contact_id: z.union([z.string(), z.number().transform(String)]).describe('Email Contact\'s ID'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address or enter "me" to represent the current user making the API call'),
		}),
		body: z.looseObject({
			company: z.string().describe('Email Contact\'s Company').optional(),
			mail_address: z.string().describe('Email Contact\'s Mail Address').optional(),
			name: z.string().describe('Email Contact\'s Name'),
			phone: z.string().describe('Email Contact\'s Phone Number').optional(),
			position: z.string().describe('Email Contact\'s Position').optional(),
			remark: z.string().describe('Email Contact\'s Remark').optional(),
			tag: z.string().describe('Email Contact\'s Tag').optional(),
		}),
	},
	'mail.user_mailbox.message.attachments.download_url': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('Message ID, the method for obtaining ID is shown in List Emails'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address, or enter me to represent the current calling interface user'),
		}),
		query: z.looseObject({
			attachment_ids: z.preprocess((value) => (typeof value === 'string' ? [value] : value), z.array(z.string())).describe('Attachment ID list'),
		}),
		response: z.looseObject({
			download_urls: z.array(z.looseObject({
				attachment_id: z.string().describe('Attachment ID').optional(),
				download_url: z.string().describe('Download link').optional(),
			})).describe('Download link list').optional(),
			failed_ids: z.array(z.unknown()).describe('List of failed attachment IDs retrieval').optional(),
			failed_reasons: z.array(z.looseObject({
				attachment_id: z.string().describe('附件 ID').optional(),
				reason: z.string().describe('失败原因').optional(),
			})).describe('附件下载链接获取失败原因').optional(),
		}),
	},
	'mail.user_mailbox.messages.batch_get': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User mailbox email address, used as the user mailbox identity'),
		}),
		body: z.looseObject({
			format: z.enum(['full', 'plain_text_full', 'metadata']).describe('需要获取的邮件内容').optional(),
			message_ids: z.array(z.unknown()).describe('The required email ID can be obtained by listing mailing lists, receiving event notifications, etc').optional(),
		}),
		response: z.looseObject({
			messages: z.array(z.looseObject({
				attachments: z.array(z.looseObject({
					attachment_type: z.number().int().describe('Attachment type').optional(),
					body: z.string().describe('The body of the attachment, encoded in base64url (maximum supported file size 37MB)').optional(),
					cid: z.string().describe('Content ID, HTML refers to the image via cid: protocol').optional(),
					filename: z.string().describe('attachment file name').optional(),
					id: z.string().describe('Attachment ID').optional(),
					is_inline: z.boolean().describe('是否为内联图片，true 表示是内联图片').optional(),
				})).describe('email attachment list').optional(),
				bcc: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('密送').optional(),
				body_calendar: z.string().describe('日历邀请内容(base64url)').optional(),
				body_html: z.string().describe('Body (base64url)').optional(),
				body_plain_text: z.string().describe('正文纯文本(base64url)').optional(),
				body_preview: z.string().describe('The first 100 characters of the plain text content of the email body, based on base64url encoding, are used to quickly…').optional(),
				cc: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('CC').optional(),
				folder_id: z.string().describe('Folder ID').optional(),
				head_from: z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				}).describe('发件人').optional(),
				in_reply_to: z.string().describe('In-Reply-To email header').optional(),
				internal_date: z.string().describe('Create/receive/send time (milliseconds)').optional(),
				label_ids: z.array(z.unknown()).describe('标签ID').optional(),
				message_id: z.string().describe('邮件id').optional(),
				message_state: z.number().int().describe('邮件状态，1为收信，2为发信，3为草稿').optional(),
				priority_type: z.string().describe('message priority').optional(),
				raw: z.string().describe('MIME mail data, based on base64url encoding').optional(),
				references: z.string().describe('References to headers').optional(),
				reply_to: z.string().describe('Reply-To email header').optional(),
				security_level: z.looseObject({
					is_header_from_external: z.boolean().describe('Is the sender an external email').optional(),
					is_risk: z.boolean().describe('Is it risk email').optional(),
					risk_banner_level: z.string().describe('risk email level').optional(),
					risk_banner_reason: z.string().describe('Risk email reasons').optional(),
					spam_banner_info: z.string().describe('命中用户黑名单的地址或域名信息').optional(),
					spam_banner_type: z.string().describe('垃圾邮件原因').optional(),
					spam_user_rule_id: z.string().describe('命中的收信规则ID').optional(),
					via_domain: z.string().describe('代发或伪造邮件展示SPF或DKIM域名').optional(),
				}).describe('安全信息').optional(),
				smtp_message_id: z.string().describe('RFC protocol id').optional(),
				subject: z.string().describe('主题').optional(),
				thread_id: z.string().describe('会话id').optional(),
				to: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('Recipient').optional(),
			})).describe('Return to email content').optional(),
		}),
	},
	'mail.user_mailbox.messages.batch_modify': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		body: z.looseObject({
			add_folder: z.string().describe('Folder to be moved into').optional(),
			add_label_ids: z.array(z.unknown()).describe('Label to be added').optional(),
			message_ids: z.array(z.unknown()).describe('The email ID that needs to be modified can be obtained by listing the email interface, receiving event notification, etc').optional(),
			remove_label_ids: z.array(z.unknown()).describe('Label to be removed').optional(),
		}),
	},
	'mail.user_mailbox.messages.batch_trash': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		body: z.looseObject({
			message_ids: z.array(z.unknown()).describe('Mail ID, which can be obtained by listing email interfaces, receiving event notifications, etc').optional(),
		}),
	},
	'mail.user_mailbox.messages.get': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('Message ID, the method for obtaining ID is shown in List Emails'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User mailbox email address, used as the user mailbox identity'),
		}),
		query: z.looseObject({
			format: z.enum(['full', 'plain_text_full', 'metadata']).describe('Mail content to obtain').optional(),
		}),
		response: z.looseObject({
			message: z.looseObject({
				attachments: z.array(z.looseObject({
					attachment_type: z.number().int().describe('Attachment type').optional(),
					cid: z.string().describe('Content ID, HTML refers to the image via cid: protocol').optional(),
					filename: z.string().describe('attachment file name').optional(),
					id: z.string().describe('Attachment ID').optional(),
					is_inline: z.boolean().describe('是否为内联图片，true 表示是内联图片').optional(),
				})).describe('email attachment list').optional(),
				bcc: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('密送').optional(),
				body_calendar: z.string().describe('日历邀请内容(base64url)').optional(),
				body_html: z.string().describe('Body (base64url)').optional(),
				body_plain_text: z.string().describe('正文纯文本(base64url)').optional(),
				body_preview: z.string().describe('The first 100 characters of the plain text content of the email body, based on base64url encoding, are used to quickly…').optional(),
				cc: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('CC').optional(),
				folder_id: z.string().describe('Folder ID').optional(),
				head_from: z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				}).describe('发件人').optional(),
				in_reply_to: z.string().describe('In-Reply-To email header').optional(),
				internal_date: z.string().describe('Create/receive/send time (milliseconds)').optional(),
				label_ids: z.array(z.unknown()).describe('标签ID').optional(),
				message_id: z.string().describe('邮件id').optional(),
				message_state: z.number().int().describe('邮件状态，1为收信，2为发信，3为草稿').optional(),
				priority_type: z.string().describe('message priority').optional(),
				references: z.string().describe('References to headers').optional(),
				reply_to: z.string().describe('Reply-To email header').optional(),
				security_level: z.looseObject({
					is_header_from_external: z.boolean().describe('Is the sender an external email').optional(),
					is_risk: z.boolean().describe('Is it risk email').optional(),
					risk_banner_level: z.string().describe('risk email level').optional(),
					risk_banner_reason: z.string().describe('Risk email reasons').optional(),
					spam_banner_info: z.string().describe('命中用户黑名单的地址或域名信息').optional(),
					spam_banner_type: z.string().describe('垃圾邮件原因').optional(),
					spam_user_rule_id: z.string().describe('命中的收信规则ID').optional(),
					via_domain: z.string().describe('代发或伪造邮件展示SPF或DKIM域名').optional(),
				}).describe('安全信息').optional(),
				smtp_message_id: z.string().describe('RFC protocol id').optional(),
				subject: z.string().describe('主题').optional(),
				thread_id: z.string().describe('会话id').optional(),
				to: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('Recipient').optional(),
			}).describe('Message body').optional(),
		}),
	},
	'mail.user_mailbox.messages.list': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		query: z.looseObject({
			folder_id: z.string().describe('Folder ID').optional(),
			label_id: z.string().describe('Label ID, support IMPORTANT, OTHER, FLAGGED, SCHEDULED and custom folder labels').optional(),
			only_unread: z.union([z.boolean(), z.stringbool()]).describe('是否只查询未读邮件').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('page size'),
			page_token: z.string().describe('Page identifier').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('Whether there are more items').optional(),
			items: z.array(z.unknown()).describe('message id list').optional(),
			page_token: z.string().describe('分页标记，当 has_more 为 true 时，会同时返回新的 page_token，否则不返回 page_token').optional(),
		}),
	},
	'mail.user_mailbox.messages.modify': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('Mail ID, which can be obtained by listing email interfaces, receiving event notifications, etc'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User mailbox email address, used as the user mailbox identity'),
		}),
		body: z.looseObject({
			add_folder: z.string().describe('Folder ID to move the message into').optional(),
			add_label_ids: z.array(z.unknown()).describe('Label IDs to add').optional(),
			remove_label_ids: z.array(z.unknown()).describe('Label IDs to remove').optional(),
		}),
	},
	'mail.user_mailbox.messages.send_status': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('邮件的业务标识ID（message_biz_id）'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('用户邮箱地址，在用户身份访问时可以直接填写me'),
		}),
		response: z.looseObject({
			details: z.array(z.looseObject({
				last_updated_time: z.number().int().describe('最后更新时间（Unix 时间戳，秒）').optional(),
				recipient: z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				}).describe('收件人信息').optional(),
				status: z.number().int().describe('投递状态').optional(),
			})).describe('收件人投递状态列表').optional(),
			message_id: z.string().describe('邮件业务标识ID').optional(),
		}),
	},
	'mail.user_mailbox.messages.trash': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('Mail ID, which can be obtained by listing the mail interface'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
	},
	'mail.user_mailbox.rules.create': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address, use me when using user_access_token'),
		}),
		body: z.looseObject({
			action: z.looseObject({
				items: z.array(z.looseObject({
					input: z.string().describe('When the type is "Move to folder," fill this field with the ID of the folder').optional(),
					type: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(8), z.literal(9), z.literal(10), z.literal(11), z.literal(12), z.literal(13)]).describe('Operation type'),
				})).describe('List of actions after matching rules'),
			}).describe('Action after match hit'),
			condition: z.looseObject({
				items: z.array(z.looseObject({
					input: z.string().describe('Match condition right value').optional(),
					operator: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7), z.literal(10)]).describe('Match condition operator').optional(),
					type: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(6), z.literal(7), z.literal(8), z.literal(9), z.literal(10), z.literal(12), z.literal(13), z.literal(14), z.literal(15), z.literal(16)]).describe('Match condition left value'),
				})).describe('Match rule list'),
				match_type: z.union([z.literal(1), z.literal(2)]).describe('Match type'),
			}).describe('Match condition'),
			ignore_the_rest_of_rules: z.boolean().describe('Is terminal filter'),
			is_enable: z.boolean().describe('Is enabled'),
			name: z.string().describe('Name'),
		}),
		response: z.looseObject({
			rule: z.looseObject({
				action: z.looseObject({
					items: z.array(z.unknown()).describe('List of actions after matching rules').optional(),
				}).describe('Action after match hit').optional(),
				condition: z.looseObject({
					items: z.array(z.unknown()).describe('Match rule list').optional(),
					match_type: z.number().int().describe('Match type').optional(),
				}).describe('Match condition').optional(),
				id: z.string().describe('ID').optional(),
				ignore_the_rest_of_rules: z.boolean().describe('Is terminal filter').optional(),
				is_enable: z.boolean().describe('Is enabled').optional(),
				name: z.string().describe('Name').optional(),
			}).describe('Auto filter').optional(),
		}),
	},
	'mail.user_mailbox.rules.delete': {
		pathParams: z.strictObject({
			rule_id: z.union([z.string(), z.number().transform(String)]).describe('Rule ID'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('用户邮箱地址 或 输入me代表当前调用接口用户'),
		}),
	},
	'mail.user_mailbox.rules.list': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address, or enter me to represent the current calling interface user'),
		}),
		response: z.looseObject({
			items: z.array(z.looseObject({
				action: z.looseObject({
					items: z.array(z.unknown()).describe('List of actions after matching rules').optional(),
				}).describe('Action after match hit').optional(),
				condition: z.looseObject({
					items: z.array(z.unknown()).describe('Match rule list').optional(),
					match_type: z.number().int().describe('Match type').optional(),
				}).describe('Match condition').optional(),
				id: z.string().describe('ID').optional(),
				ignore_the_rest_of_rules: z.boolean().describe('Is terminal filter').optional(),
				is_enable: z.boolean().describe('Is enabled').optional(),
				name: z.string().describe('Name').optional(),
			})).describe('list of auto filters').optional(),
		}),
	},
	'mail.user_mailbox.rules.reorder': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('用户邮箱地址，使用 user_access_token 时可使用 me'),
		}),
		body: z.looseObject({
			rule_ids: z.array(z.unknown()).describe('Auto filter ID list'),
		}),
	},
	'mail.user_mailbox.rules.update': {
		pathParams: z.strictObject({
			rule_id: z.union([z.string(), z.number().transform(String)]).describe('Rule ID'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address, or enter me to represent the current calling interface user'),
		}),
		body: z.looseObject({
			action: z.looseObject({
				items: z.array(z.looseObject({
					input: z.string().describe('When the type is "Move to folder," fill this field with the ID of the folder').optional(),
					type: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(8), z.literal(9), z.literal(10), z.literal(11), z.literal(12), z.literal(13)]).describe('Operation type'),
				})).describe('List of actions after matching rules'),
			}).describe('Action after match hit'),
			condition: z.looseObject({
				items: z.array(z.looseObject({
					input: z.string().describe('Match condition right value').optional(),
					operator: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7), z.literal(10)]).describe('Match condition operator').optional(),
					type: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(6), z.literal(7), z.literal(8), z.literal(9), z.literal(10), z.literal(12), z.literal(13), z.literal(14), z.literal(15), z.literal(16)]).describe('Match condition left value'),
				})).describe('Match rule list'),
				match_type: z.union([z.literal(1), z.literal(2)]).describe('Match type'),
			}).describe('Match condition'),
			ignore_the_rest_of_rules: z.boolean().describe('Is terminal filter'),
			is_enable: z.boolean().describe('Is enabled'),
			name: z.string().describe('Name'),
		}),
	},
	'mail.user_mailbox.sent_messages.get_recall_detail': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('You need to query the email ID of the withdrawal result, that is, the email ID used when calling the interface [Withdra…'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		response: z.looseObject({
			failure_count: z.number().int().describe('Number of recipients who failed to withdraw').optional(),
			items: z.array(z.looseObject({
				fail_reason: z.string().describe('Reason for the recall failure').optional(),
				is_mailing_list: z.boolean().describe('Is it a mailing group address').optional(),
				mailing_list_failure_count: z.number().int().describe('The number of failed retractions in the mail group, only when is_mailing_list true').optional(),
				mailing_list_finish_percent: z.number().int().describe('Message group completion percentage 0-100, value only when is_mailing_list true').optional(),
				mailing_list_success_count: z.number().int().describe('Number of successful withdrawals in the mailing group, only when is_mailing_list true').optional(),
				recipient_address: z.string().describe('Recipient email address').optional(),
				recipient_name: z.string().describe('recipient display name').optional(),
				status: z.string().describe('The recipient\'s withdrawal status').optional(),
			})).describe('List of withdrawal details for each recipient').optional(),
			processing_count: z.number().int().describe('Number of recipients in process').optional(),
			recall_result: z.string().describe('Withdraw final results, only meaningful recall_status done').optional(),
			recall_status: z.string().describe('Overall withdrawal progress').optional(),
			success_count: z.number().int().describe('The number of recipients who have successfully withdrawn').optional(),
		}),
	},
	'mail.user_mailbox.sent_messages.recall': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('The email ID that needs to be withdrawn, that is, the parameter returned by the call interface [Send Draft] message_id'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		response: z.looseObject({
			recall_restriction_reason: z.string().describe('Reason for withdrawal not supported').optional(),
			recall_status: z.string().describe('Withdrawn status').optional(),
		}),
	},
	'mail.user_mailbox.settings.send_as': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('Email address'),
		}),
		response: z.looseObject({
			sendable_addresses: z.array(z.looseObject({
				email_address: z.string().describe('email address').optional(),
				email_type: z.string().describe('Email address type').optional(),
				name: z.string().describe('email name').optional(),
			})).describe('Mailing address').optional(),
		}),
	},
	'mail.user_mailbox.template.attachments.download_url': {
		pathParams: z.strictObject({
			template_id: z.union([z.string(), z.number().transform(String)]).describe('邮件模板 ID'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('用户邮箱地址，作为用户邮箱身份标识'),
		}),
		query: z.looseObject({
			attachment_ids: z.preprocess((value) => (typeof value === 'string' ? [value] : value), z.array(z.string())).describe('待获取下载链接的附件 ID 列表'),
		}),
		response: z.looseObject({
			download_urls: z.array(z.looseObject({
				attachment_id: z.string().describe('Attachment ID').optional(),
				download_url: z.string().describe('Download link').optional(),
			})).describe('下载链接列表').optional(),
			failed_reasons: z.array(z.looseObject({
				attachment_id: z.string().describe('附件 ID').optional(),
				reason: z.string().describe('失败原因').optional(),
			})).describe('附件下载链接获取失败原因列表').optional(),
		}),
	},
	'mail.user_mailbox.templates.create': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('用户邮箱地址，作为用户邮箱身份标识'),
		}),
		body: z.looseObject({
			template: z.looseObject({
				attachments: z.array(z.looseObject({
					attachment_type: z.union([z.literal(1), z.literal(2)]).describe('附件类型').optional(),
					cid: z.string().describe('内容 ID，HTML 中通过 cid: 协议引用该图片').optional(),
					filename: z.string().describe('附件文件名').optional(),
					id: z.string().describe('附件 id（Drive file_key，用于引用 Drive medias 上传接口返回的 file_key）').optional(),
					is_inline: z.boolean().describe('是否为内联图片，true 表示是内联图片').optional(),
				})).describe('模板附件与内嵌图片列表').optional(),
				bccs: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址'),
					name: z.string().describe('名称').optional(),
				})).describe('默认密送地址列表').optional(),
				ccs: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址'),
					name: z.string().describe('名称').optional(),
				})).describe('默认抄送地址列表').optional(),
				is_plain_text_mode: z.boolean().describe('是否为纯文本模式').optional(),
				name: z.string().describe('模板名称，不超过 100 字符'),
				subject: z.string().describe('邮件主题，不超过 1000 字符').optional(),
				template_content: z.string().describe('模板正文（HTML 或纯文本）').optional(),
				tos: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址'),
					name: z.string().describe('名称').optional(),
				})).describe('默认收件人地址列表').optional(),
			}).describe('待创建的模板内容'),
		}),
		response: z.looseObject({
			template: z.looseObject({
				attachments: z.array(z.looseObject({
					attachment_type: z.number().int().describe('附件类型').optional(),
					cid: z.string().describe('内容 ID，HTML 中通过 cid: 协议引用该图片').optional(),
					filename: z.string().describe('附件文件名').optional(),
					id: z.string().describe('附件 id（Drive file_key，用于引用 Drive medias 上传接口返回的 file_key）').optional(),
					is_inline: z.boolean().describe('是否为内联图片，true 表示是内联图片').optional(),
				})).describe('模板附件与内嵌图片列表').optional(),
				bccs: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('默认密送地址列表').optional(),
				ccs: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('默认抄送地址列表').optional(),
				create_time: z.string().describe('模板创建时间（毫秒级时间戳字符串，避免 JS 弱类型侧 i64 精度丢失）').optional(),
				is_plain_text_mode: z.boolean().describe('是否为纯文本模式').optional(),
				name: z.string().describe('模板名称，不超过 100 字符').optional(),
				subject: z.string().describe('邮件主题，不超过 1000 字符').optional(),
				template_content: z.string().describe('模板正文（HTML 或纯文本）').optional(),
				template_id: z.string().describe('模板 id').optional(),
				tos: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('默认收件人地址列表').optional(),
			}).describe('创建成功的模板实体').optional(),
		}),
	},
	'mail.user_mailbox.templates.delete': {
		pathParams: z.strictObject({
			template_id: z.union([z.string(), z.number().transform(String)]).describe('邮件模板 ID'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('用户邮箱地址，作为用户邮箱身份标识'),
		}),
	},
	'mail.user_mailbox.templates.get': {
		pathParams: z.strictObject({
			template_id: z.union([z.string(), z.number().transform(String)]).describe('邮件模板 ID'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('用户邮箱地址，作为用户邮箱身份标识'),
		}),
		response: z.looseObject({
			template: z.looseObject({
				attachments: z.array(z.looseObject({
					attachment_type: z.number().int().describe('附件类型').optional(),
					cid: z.string().describe('内容 ID，HTML 中通过 cid: 协议引用该图片').optional(),
					filename: z.string().describe('附件文件名').optional(),
					id: z.string().describe('附件 id（Drive file_key，用于引用 Drive medias 上传接口返回的 file_key）').optional(),
					is_inline: z.boolean().describe('是否为内联图片，true 表示是内联图片').optional(),
				})).describe('模板附件与内嵌图片列表').optional(),
				bccs: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('默认密送地址列表').optional(),
				ccs: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('默认抄送地址列表').optional(),
				create_time: z.string().describe('模板创建时间（毫秒级时间戳字符串，避免 JS 弱类型侧 i64 精度丢失）').optional(),
				is_plain_text_mode: z.boolean().describe('是否为纯文本模式').optional(),
				name: z.string().describe('模板名称，不超过 100 字符').optional(),
				subject: z.string().describe('邮件主题，不超过 1000 字符').optional(),
				template_content: z.string().describe('模板正文（HTML 或纯文本）').optional(),
				template_id: z.string().describe('模板 id').optional(),
				tos: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('默认收件人地址列表').optional(),
			}).describe('模板详情').optional(),
		}),
	},
	'mail.user_mailbox.templates.list': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('用户邮箱地址，作为用户邮箱身份标识'),
		}),
		response: z.looseObject({
			items: z.array(z.looseObject({
				create_time: z.string().describe('模板创建时间（毫秒级时间戳字符串）').optional(),
				name: z.string().describe('模板名称').optional(),
				template_id: z.string().describe('模板 ID').optional(),
			})).describe('个人邮件模板列表').optional(),
		}),
	},
	'mail.user_mailbox.templates.update': {
		pathParams: z.strictObject({
			template_id: z.union([z.string(), z.number().transform(String)]).describe('邮件模板 ID'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('用户邮箱地址，作为用户邮箱身份标识'),
		}),
		body: z.looseObject({
			template: z.looseObject({
				attachments: z.array(z.looseObject({
					attachment_type: z.union([z.literal(1), z.literal(2)]).describe('附件类型').optional(),
					cid: z.string().describe('内容 ID，HTML 中通过 cid: 协议引用该图片').optional(),
					filename: z.string().describe('附件文件名').optional(),
					id: z.string().describe('附件 id（Drive file_key，用于引用 Drive medias 上传接口返回的 file_key）').optional(),
					is_inline: z.boolean().describe('是否为内联图片，true 表示是内联图片').optional(),
				})).describe('模板附件与内嵌图片列表').optional(),
				bccs: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址'),
					name: z.string().describe('名称').optional(),
				})).describe('默认密送地址列表').optional(),
				ccs: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址'),
					name: z.string().describe('名称').optional(),
				})).describe('默认抄送地址列表').optional(),
				is_plain_text_mode: z.boolean().describe('是否为纯文本模式').optional(),
				name: z.string().describe('模板名称，不超过 100 字符'),
				subject: z.string().describe('邮件主题，不超过 1000 字符').optional(),
				template_content: z.string().describe('模板正文（HTML 或纯文本）').optional(),
				tos: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址'),
					name: z.string().describe('名称').optional(),
				})).describe('默认收件人地址列表').optional(),
			}).describe('替换后的完整模板内容（全量替换）'),
		}),
		response: z.looseObject({
			template: z.looseObject({
				attachments: z.array(z.looseObject({
					attachment_type: z.number().int().describe('附件类型').optional(),
					cid: z.string().describe('内容 ID，HTML 中通过 cid: 协议引用该图片').optional(),
					filename: z.string().describe('附件文件名').optional(),
					id: z.string().describe('附件 id（Drive file_key，用于引用 Drive medias 上传接口返回的 file_key）').optional(),
					is_inline: z.boolean().describe('是否为内联图片，true 表示是内联图片').optional(),
				})).describe('模板附件与内嵌图片列表').optional(),
				bccs: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('默认密送地址列表').optional(),
				ccs: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('默认抄送地址列表').optional(),
				create_time: z.string().describe('模板创建时间（毫秒级时间戳字符串，避免 JS 弱类型侧 i64 精度丢失）').optional(),
				is_plain_text_mode: z.boolean().describe('是否为纯文本模式').optional(),
				name: z.string().describe('模板名称，不超过 100 字符').optional(),
				subject: z.string().describe('邮件主题，不超过 1000 字符').optional(),
				template_content: z.string().describe('模板正文（HTML 或纯文本）').optional(),
				template_id: z.string().describe('模板 id').optional(),
				tos: z.array(z.looseObject({
					mail_address: z.string().describe('邮件地址').optional(),
					name: z.string().describe('名称').optional(),
				})).describe('默认收件人地址列表').optional(),
			}).describe('更新后的模板').optional(),
		}),
	},
	'mail.user_mailbox.threads.batch_modify': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		body: z.looseObject({
			add_folder: z.string().describe('Folder to be moved into').optional(),
			add_label_ids: z.array(z.unknown()).describe('Label to be added').optional(),
			remove_label_ids: z.array(z.unknown()).describe('Label to be removed').optional(),
			thread_ids: z.array(z.unknown()).describe('The mail thread ID for the action, which can be obtained by listing the mail threads').optional(),
		}),
	},
	'mail.user_mailbox.threads.batch_trash': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		body: z.looseObject({
			thread_ids: z.array(z.unknown()).describe('Mailbox thread ID, which can be obtained by listing the mail thread interface').optional(),
		}),
	},
	'mail.user_mailbox.threads.get': {
		pathParams: z.strictObject({
			thread_id: z.union([z.string(), z.number().transform(String)]).describe('Mail thread ID'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		query: z.looseObject({
			format: z.enum(['full', 'plain_text_full', 'metadata']).describe('Specifies the returned mail content format').optional(),
			include_spam_trash: z.union([z.boolean(), z.stringbool()]).describe('Whether to include messages from the spam folder (SPAM) and trash folder (TRASH)').optional(),
		}),
		response: z.looseObject({
			thread: z.looseObject({
				body_preview: z.string().describe('A summary of the latest email within the thread for a quick preview of the core content of the email').optional(),
				id: z.string().describe('Thread ID').optional(),
				messages: z.array(z.looseObject({
					attachments: z.array(z.unknown()).describe('email attachment list').optional(),
					bcc: z.array(z.unknown()).describe('密送').optional(),
					body_calendar: z.string().describe('日历邀请内容(base64url)').optional(),
					body_html: z.string().describe('Body (base64url)').optional(),
					body_plain_text: z.string().describe('正文纯文本(base64url)').optional(),
					body_preview: z.string().describe('The first 100 characters of the plain text content of the email body, based on base64url encoding, are used to quickly…').optional(),
					cc: z.array(z.unknown()).describe('CC').optional(),
					folder_id: z.string().describe('Folder ID').optional(),
					head_from: z.record(z.string(), z.unknown()).describe('发件人').optional(),
					in_reply_to: z.string().describe('In-Reply-To email header').optional(),
					internal_date: z.string().describe('Create/receive/send time (milliseconds)').optional(),
					label_ids: z.array(z.unknown()).describe('标签ID').optional(),
					message_id: z.string().describe('邮件id').optional(),
					message_state: z.number().int().describe('邮件状态，1为收信，2为发信，3为草稿').optional(),
					priority_type: z.string().describe('message priority').optional(),
					references: z.string().describe('References to headers').optional(),
					reply_to: z.string().describe('Reply-To email header').optional(),
					security_level: z.record(z.string(), z.unknown()).describe('安全信息').optional(),
					smtp_message_id: z.string().describe('RFC protocol id').optional(),
					subject: z.string().describe('主题').optional(),
					thread_id: z.string().describe('会话id').optional(),
					to: z.array(z.unknown()).describe('Recipient').optional(),
				})).describe('Mailing list in conversation').optional(),
			}).describe('email conversation').optional(),
		}),
	},
	'mail.user_mailbox.threads.list': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		query: z.looseObject({
			folder_id: z.string().describe('Folder ID, support INBOX, SENT, SPAM, ARCHIVED, SCHEDULED, TRASH, DRAFT and custom folder ID').optional(),
			label_id: z.string().describe('Label ID, support IMPORTANT, OTHER, FLAGGED and custom label ID').optional(),
			only_unread: z.union([z.boolean(), z.stringbool()]).describe('Whether to query only unread threads').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('paging size'),
			page_token: z.string().describe('分页标记，第一次请求不填，表示从头开始遍历').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('是否还有更多项').optional(),
			items: z.array(z.looseObject({
				body_preview: z.string().describe('A summary of the latest email within the thread for a quick preview of the core content of the email').optional(),
				id: z.string().describe('Thread ID').optional(),
			})).describe('conversation list').optional(),
			page_token: z.string().describe('分页标记，当 has_more 为 true 时，会同时返回新的 page_token，否则不返回 page_token').optional(),
		}),
	},
	'mail.user_mailbox.threads.modify': {
		pathParams: z.strictObject({
			thread_id: z.union([z.string(), z.number().transform(String)]).describe('Mail thread ID'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		body: z.looseObject({
			add_folder: z.string().describe('Folder to be moved into').optional(),
			add_label_ids: z.array(z.unknown()).describe('Label to be added').optional(),
			remove_label_ids: z.array(z.unknown()).describe('Label to be removed').optional(),
		}),
	},
	'mail.user_mailbox.threads.trash': {
		pathParams: z.strictObject({
			thread_id: z.union([z.string(), z.number().transform(String)]).describe('Mail thread ID'),
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
	},
	'mail.user_mailboxes.accessible_mailboxes': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address, you can fill in me under user identity'),
		}),
		response: z.looseObject({
			accessible_mailboxes: z.array(z.looseObject({
				email_address: z.string().describe('email address').optional(),
				email_type: z.string().describe('Email address type').optional(),
			})).describe('All mailbox information accessible to users, including primary and public mailboxes').optional(),
		}),
	},
	'mail.user_mailboxes.profile': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('Only support filling in me'),
		}),
		response: z.looseObject({
			not_found_reason: z.string().describe('邮箱地址不存在时的未命中原因').optional(),
			primary_email_address: z.string().describe('user primary email address').optional(),
		}),
	},
	'mail.user_mailboxes.search': {
		pathParams: z.strictObject({
			user_mailbox_id: z.union([z.string(), z.number().transform(String)]).describe('User email address'),
		}),
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('Flip parameter: The number of results returned on a single page.;Default value: 15.;Range: 1 to 15').optional(),
			page_token: z.string().describe('翻页 token：首页无需传参，后续请求使用上一次返回的 page_token 实现翻页').optional(),
		}),
		body: z.looseObject({
			filter: z.looseObject({
				bcc: z.array(z.unknown()).describe('Filter by BCC recipient name or email address').optional(),
				cc: z.array(z.unknown()).describe('Filter by CC recipient name or email address').optional(),
				create_time: z.looseObject({
					end_time: z.string().describe('The cutoff time for the time range').optional(),
					start_time: z.string().describe('The start time of the time range').optional(),
				}).describe('Mail Receive time range filter to return only messages within the selected time range.;Limitation: The time frame for a…').optional(),
				folder: z.array(z.unknown()).describe('Folder name filter, only return the mail in the selected directory').optional(),
				from: z.array(z.unknown()).describe('Sender name or email address filter to return only messages from that sender').optional(),
				has_attachment: z.boolean().describe('Whether to filter only emails with attachments, default value: No').optional(),
				is_unread: z.boolean().describe('Whether to filter only unread messages, the default is No').optional(),
				label: z.array(z.unknown()).describe('Custom label name filter to return only messages containing the specified custom label').optional(),
				subject: z.string().describe('Mail subject search returns only the results that can find the search term in the subject').optional(),
				to: z.array(z.unknown()).describe('Recipient name or email address filter to return only messages that contain the recipient in the recipient list').optional(),
			}).describe('It is used for fine filtering of search results, and supports multi-dimensional combination filtering by sender, recipi…').optional(),
			query: z.string().describe('Search for keywords.').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('可继续翻页').optional(),
			items: z.array(z.looseObject({
				display_info: z.string().describe('Card containing the email\'s basic information').optional(),
				id: z.string().describe('message unique identifier').optional(),
				meta_data: z.looseObject({
					create_time: z.string().describe('email reception time').optional(),
					from: z.record(z.string(), z.unknown()).describe('邮件发件人').optional(),
					message_biz_id: z.string().describe('message unique identifier').optional(),
					thread_id: z.string().describe('mail thread ID').optional(),
					title: z.string().describe('email subject').optional(),
				}).describe('mail meta').optional(),
			})).describe('Search result list').optional(),
			notice: z.string().describe('Search for supplementary prompt information, returning additional instructions for this search, such as: query was trun…').optional(),
			page_token: z.string().describe('翻页用的token').optional(),
			total: z.number().int().describe('number of search hits').optional(),
		}),
	},
} satisfies Record<string, FeishuApiSchemas>;
