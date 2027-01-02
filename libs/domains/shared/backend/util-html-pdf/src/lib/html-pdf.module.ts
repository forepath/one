import { Global, Module } from '@nestjs/common';

import { HtmlPdfRendererService } from './html-pdf-renderer.service';

/** Import it once in the application, so that everything shares one browser. */
@Global()
@Module({ providers: [HtmlPdfRendererService], exports: [HtmlPdfRendererService] })
export class HtmlPdfModule {}
