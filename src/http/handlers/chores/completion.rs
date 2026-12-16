use laravel::prelude::*;

use crate::dashboard::chores::Chores;

#[laravel::input]
#[validate(anyone)]
pub struct Completion {
    /// Who did the chore, for chores anyone may do.
    #[validate(one_of(["wes", "claudia", "buzzsaw", "skidmark"]))]
    pub by: Option<String>,
}

pub async fn store(
    Params(chore): Params<u64>,
    chores: Inject<Chores>,
    Valid(input): Valid<Completion>,
) -> laravel::Result<Redirect> {
    chores.complete(chore, input.by).await?.or_abort(404)?;

    Ok(Redirect::back())
}

pub async fn destroy(Params(chore): Params<u64>, chores: Inject<Chores>) -> laravel::Result<Redirect> {
    chores.undo(chore).await?.or_abort(404)?;

    Ok(Redirect::back())
}
