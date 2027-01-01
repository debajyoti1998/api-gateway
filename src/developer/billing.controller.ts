import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { Developer } from '../entities/developer.entity';
import { BillingService } from './billing.service';
import { CurrentDeveloper } from './current-developer.decorator';
import { DeveloperAuthGuard } from './developer-auth.guard';
import { TIERS } from './tiers';

@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  /** Lets the portal UI decide whether to show checkout or a direct switch. */
  @Get('developer/billing/config')
  config() {
    return {
      enabled: this.billing.isEnabled(),
      proPricePerMonth: TIERS.pro.pricePerMonth,
    };
  }

  @UseGuards(DeveloperAuthGuard)
  @Post('developer/billing/checkout')
  checkout(@CurrentDeveloper() dev: Developer) {
    return this.billing.createCheckout(dev);
  }

  @UseGuards(DeveloperAuthGuard)
  @Post('developer/billing/portal')
  portal(@CurrentDeveloper() dev: Developer) {
    return this.billing.createPortal(dev);
  }

  /**
   * Stripe webhook. Receives the RAW request body (see configureApp) so the
   * signature can be verified. Public, but authenticated by that signature.
   */
  @Post('billing/webhook')
  @HttpCode(200)
  async webhook(
    @Req() req: Request & { body: Buffer },
    @Headers('stripe-signature') signature: string,
  ) {
    let event;
    try {
      event = this.billing.verifyEvent(req.body, signature);
    } catch (err) {
      throw new BadRequestException(
        `Webhook signature verification failed: ${(err as Error).message}`,
      );
    }
    await this.billing.handleEvent(event);
    return { received: true };
  }
}
