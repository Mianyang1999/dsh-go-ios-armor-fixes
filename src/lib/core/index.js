// 半边根门面：0.7.7 半边的实现放在 lib/core/lib/（保持上游 lib/ 与 patches/ 平级的相对布局），
// 这里只做一层转发，union 入口按 1.2.3 的写法从 './lib/core/index.js' 取两半。
export * from './lib/index.js'
