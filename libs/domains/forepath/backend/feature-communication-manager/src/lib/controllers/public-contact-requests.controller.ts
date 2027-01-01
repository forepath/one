import { Public } from '@forepath/shared/backend/util-access';
import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { TurnstileCaptcha } from 'nest-cloudflare-turnstile';

import { PUBLIC_SUBMISSION_THROTTLE } from '../constants/public-throttle.constants';
import { ContactRequestResponseDto } from '../dto/contact-request-response.dto';
import { CreateContactRequestDto } from '../dto/create-contact-request.dto';
import { ContactRequestService } from '../services/contact-request.service';

@Public({ reason: 'Visitors write to us without an account', protectedBy: 'captcha and request limit' })
@Controller('public/contact-requests')
export class PublicContactRequestsController {
  constructor(private readonly contactRequestService: ContactRequestService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Throttle(PUBLIC_SUBMISSION_THROTTLE)
  @TurnstileCaptcha()
  submit(@Body() dto: CreateContactRequestDto): Promise<ContactRequestResponseDto> {
    return this.contactRequestService.submitContactRequest(dto);
  }
}
