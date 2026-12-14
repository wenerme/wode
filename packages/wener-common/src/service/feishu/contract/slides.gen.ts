// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { previewable } from '../schema/common';
import * as s from '../schema/slides.gen';
import { both, feishu, highRisk, read, write } from './meta';

export const FeishuSlidesContract = {
	createSlidesPresentation: feishu
		.input(s.FeishuCreateSlidesPresentationInputSchema)
		.output(previewable(s.FeishuSlidesCreateOutputSchema))
		.meta(write(both, 'Create an XML slides presentation.', { catalog: 'slides.xml_presentations.create' })),
	getSlidesPresentation: feishu
		.input(s.FeishuGetSlidesPresentationInputSchema)
		.output(s.FeishuSlidesGetOutputSchema)
		.meta(read(both, 'Get an XML slides presentation by ID.', { catalog: 'slides.xml_presentations.get' })),
	getSlide: feishu
		.input(s.FeishuGetSlideInputSchema)
		.output(s.FeishuSlideGetOutputSchema)
		.meta(read(both, 'Get a single slide from an XML presentation by ID or number.', { catalog: 'slides.xml_presentation.slide.get' })),
	createSlide: feishu
		.input(s.FeishuCreateSlideInputSchema)
		.output(previewable(s.FeishuSlideCreateOutputSchema))
		.meta(write(both, 'Insert a new slide into an XML presentation.', { catalog: 'slides.xml_presentation.slide.create' })),
	replaceSlide: feishu
		.input(s.FeishuReplaceSlideInputSchema)
		.output(previewable(s.FeishuSlideReplaceOutputSchema))
		.meta(highRisk(both, 'Replace parts or full XML content of a slide in place.', { catalog: 'slides.xml_presentation.slide.replace' })),
	deleteSlide: feishu
		.input(s.FeishuDeleteSlideInputSchema)
		.output(previewable(s.FeishuSlideDeleteOutputSchema))
		.meta(highRisk(both, 'Delete a slide from an XML presentation.', { catalog: 'slides.xml_presentation.slide.delete' })),
	listSlidesHistories: feishu
		.input(s.FeishuListSlidesHistoriesInputSchema)
		.output(s.FeishuSlidesHistoryPageOutputSchema)
		.meta(read(both, 'List history versions of an XML presentation.', { catalog: 'slides.xml_presentation.history.list' })),
	revertSlidesHistory: feishu
		.input(s.FeishuRevertSlidesHistoryInputSchema)
		.output(previewable(s.FeishuSlidesRevertOutputSchema))
		.meta(highRisk(both, 'Revert an XML presentation to a historical version.', { catalog: 'slides.xml_presentation.history.revert' })),
	getSlidesRevertStatus: feishu
		.input(s.FeishuGetSlidesRevertStatusInputSchema)
		.output(s.FeishuSlidesRevertStatusOutputSchema)
		.meta(read(both, 'Check the status of a presentation history revert task.', { catalog: 'slides.xml_presentation.history.revert_status' })),
	listSlideImages: feishu
		.input(s.FeishuListSlideImagesInputSchema)
		.output(s.FeishuSlideImagesOutputSchema)
		.meta(read(both, 'Request rendered screenshot image metadata for slides in a presentation.', { catalog: 'slides.xml_presentation.slide_image.list' })),
	renderSlideImage: feishu
		.input(s.FeishuRenderSlideImageInputSchema)
		.output(previewable(s.FeishuSlideRenderOutputSchema))
		.meta(write(both, 'Render slide XML content into a preview image.', { catalog: 'slides.xml_presentation.slide_image.render' })),
};
