import { Buffer } from 'buffer';
import EventEmitter from 'events';
import Stream from 'stream-browserify';
import util from 'util';

(window as any).global = window;
(window as any).Buffer = Buffer;
(window as any).process = { env: {} };
(window as any).EventEmitter = EventEmitter;
(window as any).Stream = Stream;
(window as any).util = util;

// Polyfill util.inherits to be more robust
if (util && !util.inherits) {
  (util as any).inherits = function(ctor: any, superCtor: any) {
    if (superCtor) {
      ctor.super_ = superCtor;
      ctor.prototype = Object.create(superCtor.prototype, {
        constructor: {
          value: ctor,
          enumerable: false,
          writable: true,
          configurable: true
        }
      });
    }
  };
}

import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
