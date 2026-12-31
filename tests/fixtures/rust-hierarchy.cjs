// Pinned to the same fixture commit (a × 40) as reference-fixture and definition-search.
module.exports={
  "src/persist.rs":"pub trait Persist {}",
  "src/inspect.rs":"pub trait Inspect {}",
  "src/api.rs":[
    "use crate::persist::Persist as Save;",
    "use crate::inspect::Inspect;",
    "pub trait Sandbox: Save where Self: Inspect {",
    "    fn start(&self);",
    "    fn stop(&self) {}",
    "}"
  ].join("\n"),
  "src/virt.rs":"pub struct VirtSandbox;\nimpl VirtSandbox {\n    pub fn new() -> Self { Self }\n}",
  "src/virt/api.rs":"use super::VirtSandbox;\nuse crate::api::Sandbox;\nimpl Sandbox for VirtSandbox {\n    fn start(&self) {}\n}",
  "src/virt/state.rs":"use super::VirtSandbox;\nimpl crate::persist::Persist for VirtSandbox {}\nimpl crate::inspect::Inspect for VirtSandbox {}",
  "src/mock.rs":[
    "use crate::api::Sandbox as Engine;",
    "struct MockSandbox;",
    "impl crate::persist::Persist for MockSandbox {}",
    "impl crate::inspect::Inspect for MockSandbox {}",
    "impl Engine for MockSandbox {",
    "    fn start(&self) {}",
    "    fn stop(&self) {}",
    "}"
  ].join("\n")
};
