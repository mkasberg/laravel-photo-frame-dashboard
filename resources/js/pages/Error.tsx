type Props = { error: { status: number; message: string } };

export default function Error({ error }: Props) {
    return (
        <main className="error-page">
            <b className="num">{error.status}</b>
            <p className="serif">{error.message}</p>
            <a className="btn btn--ghost" href="/">
                Back to Today
            </a>
        </main>
    );
}
