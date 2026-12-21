import type { TemplateKit } from '../TemplateApp';
import { Shell, Notice } from './Shell';
import { Home } from './Home';
import { Catalog } from './Catalog';
import { ProductPage } from './Product';
import { Cart } from './Cart';
import './store.css';

export const galeriaKit: TemplateKit = {
  Shell,
  Home,
  Catalog,
  Product: ProductPage,
  Cart,
  Notice,
  fontsHref: 'https://fonts.googleapis.com/css2?family=Jost:wght@100..900&family=Manrope:wght@200..800&display=swap',
};
