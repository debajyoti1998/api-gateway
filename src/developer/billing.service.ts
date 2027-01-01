import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import Stripe from 'stripe';
import { ApiKey } from '../entities/api-key.entity';
import { Developer } from '../entities/developer.entity';
import { TIERS } from './tiers';

/**
 * Stripe-backed billing. Upgrades to the paid tier go through Stripe Checkout;
 * a webhook flips the developer to Pro on successful payment and back to Free on
 * cancellation. The whole feature is a no-op when Stripe isn't configured, so
 * the gateway runs fine without billing keys.
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  private readonly stripe: Stripe | null;
  private readonly proPriceId: string;
  private readonly webhookSecret: string;
  private readonly successUrl: string;
  private readonly cancelUrl: string;

  constructor(
    config: ConfigService,
    @InjectRepository(Developer)
    private readonly developers: Repository<Developer>,
    @InjectRepository(ApiKey)
    private readonly keys: Repository<ApiKey>,
  ) {
    const secretKey = config.get<string>('stripe.secretKey')!;
    this.proPriceId = config.get<string>('stripe.proPriceId')!;
    this.webhookSecret = config.get<string>('stripe.webhookSecret')!;
    this.stripe = secretKey ? new Stripe(secretKey) : null;

    const base = config.get<string>('appBaseUrl');
    this.successUrl = `${base}/portal?billing=success`;
    this.cancelUrl = `${base}/portal?billing=cancelled`;
  }

  isEnabled(): boolean {
    return !!this.stripe && !!this.proPriceId;
  }

  private client(): Stripe {
    if (!this.stripe || !this.proPriceId) {
      throw new ServiceUnavailableException('Billing is not configured');
    }
    return this.stripe;
  }

  /** Creates (or reuses) a Stripe customer and returns a Checkout URL for Pro. */
  async createCheckout(developer: Developer): Promise<{ url: string }> {
    const stripe = this.client();
    const customerId = await this.ensureCustomer(developer);

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: this.proPriceId, quantity: 1 }],
      success_url: this.successUrl,
      cancel_url: this.cancelUrl,
      metadata: { developerId: developer.id },
    });
    if (!session.url) throw new BadRequestException('Could not start checkout');
    return { url: session.url };
  }

  /** A Stripe Billing Portal URL where the developer can cancel/manage. */
  async createPortal(developer: Developer): Promise<{ url: string }> {
    const stripe = this.client();
    if (!developer.stripeCustomerId) {
      throw new BadRequestException('No billing account yet — upgrade first');
    }
    const session = await stripe.billingPortal.sessions.create({
      customer: developer.stripeCustomerId,
      return_url: this.successUrl,
    });
    return { url: session.url };
  }

  private async ensureCustomer(developer: Developer): Promise<string> {
    if (developer.stripeCustomerId) return developer.stripeCustomerId;
    const customer = await this.client().customers.create({
      email: developer.email,
      metadata: { developerId: developer.id },
    });
    developer.stripeCustomerId = customer.id;
    await this.developers.save(developer);
    return customer.id;
  }

  /** Verifies a webhook's signature and returns the parsed event. */
  verifyEvent(rawBody: Buffer, signature: string): Stripe.Event {
    return this.client().webhooks.constructEvent(
      rawBody,
      signature,
      this.webhookSecret,
    );
  }

  async handleEvent(event: Stripe.Event): Promise<void> {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const developerId = session.metadata?.developerId;
        if (developerId) {
          await this.setTier(
            developerId,
            'pro',
            session.subscription as string,
          );
        }
        break;
      }
      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription;
        await this.downgradeByCustomer(sub.customer as string);
        break;
      }
      default:
        this.logger.debug(`Unhandled Stripe event: ${event.type}`);
    }
  }

  private async setTier(
    developerId: string,
    tier: 'pro',
    subscriptionId: string | null,
  ): Promise<void> {
    const dev = await this.developers.findOne({ where: { id: developerId } });
    if (!dev) return;
    dev.tier = tier;
    dev.stripeSubscriptionId = subscriptionId;
    await this.developers.save(dev);
    await this.keys.update(
      { developerId },
      { rateLimitPerMinute: TIERS[tier].rateLimitPerMinute },
    );
    this.logger.log(`Developer ${dev.email} upgraded to ${tier}`);
  }

  private async downgradeByCustomer(customerId: string): Promise<void> {
    const dev = await this.developers.findOne({
      where: { stripeCustomerId: customerId },
    });
    if (!dev) return;
    dev.tier = 'free';
    dev.stripeSubscriptionId = null;
    await this.developers.save(dev);
    await this.keys.update(
      { developerId: dev.id },
      { rateLimitPerMinute: TIERS.free.rateLimitPerMinute },
    );
    this.logger.log(`Developer ${dev.email} downgraded to free`);
  }
}
