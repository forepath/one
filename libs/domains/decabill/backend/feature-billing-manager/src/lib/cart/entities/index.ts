import { CartItemEntity } from './cart-item.entity';
import { CartEntity } from './cart.entity';
import { CheckoutEntity } from './checkout.entity';

export { CartEntity } from './cart.entity';
export { CartItemEntity } from './cart-item.entity';
export { CheckoutEntity, type CheckoutComponentRecord } from './checkout.entity';

/** Cart and checkout tables (TypeORM registration of the app and the billing module). */
export const CART_ENTITIES = [CartEntity, CartItemEntity, CheckoutEntity];
